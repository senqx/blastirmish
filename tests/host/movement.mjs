// Four seats, one rendered client. Sample the same interpolated position as the canvas.
import assert from 'node:assert/strict';
import { connectBrowser } from '../cdp.mjs';

const [chrome, host] = process.argv.slice(2);
const b = await connectBrowser(chrome);
try {
  await b.send('Page.enable');
  await b.send('Page.navigate', { url: host });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Timing');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js(`(async()=>{
    const {RemoteArena}=await import('/network.mjs');
    const tick=RemoteArena.prototype.tick;
    RemoteArena.prototype.tick=function(...args){window.arena=this;return tick.apply(this,args)};
    const {version}=await (await fetch('/api/version')).json();
    window.guests=[];
    for(let i=1;i<4;i++){
      const r=await fetch('/api/join',{method:'POST',body:JSON.stringify({version,nickname:'Timing '+i})});
      if(!r.ok)throw Error(await r.text());
      const {token}=await r.json();
      guests.push(new EventSource('/api/events?token='+token));
    }
  })()`);
  await b.click('[data-mode=ffa]');
  await b.click('#launchMatch');
  await b.wait('window.arena?.time>.1');
  const { samples, overshoot } = await b.js(`(async()=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const samples=[];
    for(let i=0;i<24;i++){
      const dir=i%2?-1:1, key=dir===1?'d':'a', code=dir===1?'KeyD':'KeyA';
      const x=()=>arena.position(arena.players[0],performance.now())[0];
      const startX=x(), start=performance.now();
      dispatchEvent(new KeyboardEvent('keydown',{key,code}));
      let elapsed;
      do {
        await frame();
        elapsed=performance.now()-start;
        if(elapsed>2000)throw Error('Movement timed out at '+startX+' in direction '+dir);
      }while(dir*(x()-startX)<.015);
      samples.push(elapsed);
      await new Promise(r=>setTimeout(r,65));
      dispatchEvent(new KeyboardEvent('keyup',{key,code}));
      await new Promise(r=>setTimeout(r,200));
    }
    const overshoot=[];
    const key=(type,dir)=>dispatchEvent(new KeyboardEvent(type,{
      key:dir>0?'d':'a', code:dir>0?'KeyD':'KeyA'
    }));
    const x=()=>arena.position(arena.players[0],performance.now())[0];
    let dir=1;
    key('keydown',dir);
    await new Promise(r=>setTimeout(r,180));
    for(let i=0;i<8;i++){
      const origin=x(), start=performance.now();
      key('keyup',dir);
      dir=-dir;
      key('keydown',dir);
      let worst=0;
      while(dir*(x()-origin)<.015){
        worst=Math.max(worst,-dir*(x()-origin));
        if(performance.now()-start>2000)throw Error('Direction reversal timed out');
        await frame();
      }
      overshoot.push(worst);
      await new Promise(r=>setTimeout(r,100));
    }
    key('keyup',dir);
    guests.forEach(s=>s.close());
    return {samples,overshoot};
  })()`);
  assert.equal(samples.length, 24);
  samples.sort((a, c) => a - c);
  const percentile = p => samples[Math.ceil(p * samples.length) - 1];
  console.log(
    JSON.stringify({
      host,
      count: samples.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
      max: samples.at(-1),
      maxReverseOvershootTiles: Math.max(...overshoot),
    }),
  );
} finally {
  await b.close();
}
