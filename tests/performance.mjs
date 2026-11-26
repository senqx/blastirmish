import { connectBrowser } from './cdp.mjs';
import fs from 'node:fs/promises';

// Measures real browser frames and synthetic 90 Hz frames in actual matches.
// Use an otherwise idle machine; background CPU load makes the numbers unreliable.
const throttle = Number(process.argv[3] ?? 1);
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser');
let instrumentation;
const summary = `a=>{a=a.slice().sort((x,y)=>x-y);return {median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)],max:a.at(-1),samples:a.length}}`;

async function launch(theme) {
  await b.js(`(async()=>{
    const click=id=>document.querySelector(id).click();
    const until=async test=>{for(let i=0;i<500&&!test();i++)await new Promise(r=>setTimeout(r,10));if(!test())throw Error('Timed out starting a match');};
    if(!document.body.classList.contains('in-menu'))click('#confirmLeave');
    click('#playMenu');click('#hostPlay');
    await until(()=>!document.querySelector('#nicknamePanel').hidden);
    document.querySelector('#nickname').value='Miner';document.querySelector('#nicknameForm').requestSubmit();
    await until(()=>!document.querySelector('#lobbyPanel').hidden);
    for(let i=0;i<3;i++)click('#botPlus');
    await until(()=>!document.querySelector('#chooseMap').disabled);
    click('#chooseMap');document.querySelector('[data-arena="${theme}"]').click();click('#launchMatch');
    await until(()=>!document.body.classList.contains('in-menu') && Bridge.readState().time>0);
  })()`);
}

async function virtualFrames(label, setup) {
  // Yield between frames: a tight loop queues canvas work and reports
  // browser flushes as false frame spikes.
  return b.js(`(async()=>{${setup};const times=[];const start=performance.now();let i=0;
    for(;i<900&&!Bridge.readState().result;i++){await new Promise(r=>setTimeout(r,0));const before=performance.now();renderFrame(start+i*1000/90);times.push(performance.now()-before);}
    return {scenario:${JSON.stringify(label)},gameSecondsEnd:Bridge.readState().time,...(${summary})(times),budgetMs:1000/90};})()`);
}

try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1200,
    height: 940,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await b.send('Page.navigate', { url: 'about:blank' });
  await b.wait("location.href==='about:blank'");
  instrumentation = await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.frameCosts=[];window.frameIntervals=[];window.lastFrame=0;const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=callback=>raf(time=>{if(window.lastFrame)window.frameIntervals.push(time-window.lastFrame);window.lastFrame=time;const start=performance.now();callback(time);window.frameCosts.push(performance.now()-start);});`,
  });
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.js(
    "(async()=>{window.Bridge=await import('/engine/bridge.mjs');window.renderFrame=(await import('/game.mjs')).renderFrame;})()",
  );
  const simulation = await b.js(
    `(()=>{const a=new Bridge.Arena();const times=[];for(let i=0;i<1800;i++){if(a.result)a.resetRound();const start=performance.now();a.move(0,0,0);a.tick(1/120);times.push(performance.now()-start);}return (${summary})(times);})()`,
  );

  await launch(0);
  await b.js('window.frameCosts=[];window.frameIntervals=[];window.lastFrame=0');
  await b.delay(6000);
  await b.assert(
    "!document.body.classList.contains('in-menu') && Bridge.readState().time>4",
    'Real frame sample is taken during an active match',
  );
  const realFrames = await b.js(
    `({workMs:(${summary})(frameCosts),intervalMs:(${summary})(frameIntervals),devicePixelRatio,viewport:[innerWidth,innerHeight]})`,
  );
  const volcano = await virtualFrames('Volcano opening', '');
  await launch(3);
  const labCollapse = await virtualFrames(
    'Lab black-hole collapse',
    'window.fixture=new Bridge.Arena(0,1,{theme:3,activeMask:15,botMask:14,teamMask:-1});fixture.tick(112)',
  );
  const results = {
    simulationMs: simulation,
    realFrames,
    virtual90FrameWorkMs: [volcano, labCollapse],
    cpuThrottle: throttle,
  };
  console.log(JSON.stringify(results, null, 2));
  await fs.writeFile(
    process.argv[2] ?? 'build-browser/performance.json',
    JSON.stringify(results, null, 2) + '\n',
  );
  if (b.errors.length) throw Error(b.errors.join('\n'));
} finally {
  await b.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (instrumentation)
    await b.send('Page.removeScriptToEvaluateOnNewDocument', {
      identifier: instrumentation.identifier,
    });
  b.close();
}
