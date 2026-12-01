// Only the identity provider and HTTPS service are substituted here.
// Server-side queue/draft/game/result behaviour is exercised in tests/ranked.py.
import { execFileSync } from 'node:child_process';
import { connectBrowser } from './cdp.mjs';
const ticks = Array(15).fill('tick .1').join('\n');
const trace = execFileSync('build-native/lan_engine', [], {
  encoding: 'utf8',
  maxBuffer: 2000000,
  input:
    ['start 1 4 0 0 15 0 6 0', 'out 1', 'out 2', ticks, 'next', ticks, 'next', ticks, 'state'].join(
      '\n',
    ) + '\n',
});
const final = JSON.parse(trace.trim().split('\n').at(-1)).state;
if (!final.result?.matchOver) throw Error('Expected completed C++ team match');
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/ranked');
try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 740,
    height: 360,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Test explorer');
  await b.assert(
    "document.querySelector('#rankOpen').hidden",
    'Guest web home has no ranked controls',
  );
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
    window.Capacitor={isNativePlatform:()=>true,Plugins:{RankedIdentity:{authorize:async({interactive})=>({authenticated:interactive,code:'single-use',origin:'https://ranked.invalid'})}}};
    const original=window.fetch;let queued=false;
    window.fetch=async(url,opts)=>{
      if(!String(url).startsWith('https://ranked.invalid/'))return original(url,opts);
      const path=url.split('/').pop(),data=JSON.parse(opts.body);
      let result={};
      const p={ffa:{rating:1020,matches:4},teams:{rating:997,matches:2}};
      if(path==='session')result={profile:p,token:'seat'};
      else if(opts.headers.Authorization!=='Bearer seat')throw Error('Missing session');
      else if(path==='profile') result=p;
      else if(path==='queue'){queued=true;result={phase:'queue',mode:data.mode,count:3}}
      else if(path==='leave'){window.left=true;window.finalReplay=null;queued=false;result={phase:'idle'}}
      else if(path==='state' && window.finalReplay)result={phase:'game',match:'b',seat:0,room:{phase:'game',state:window.finalReplay,slots:['One','Two','Three','Four'].map(name=>({name})),mode:'teams',countdown:0},delta:16,kills:[2,0,1,0],departed:[1,2]};
      else if(path==='cancel'){queued=false;window.cancelled=true}
      else if(path==='veto'){window.voted=data.arena;result={phase:'veto',match:'a',turn:1,seat:0,mode:'teams',names:['One','Two','Three','Four'],seconds:9,bans:[data.arena]}}
      else result=queued?{phase:'veto',match:'a',turn:0,seat:0,mode:'teams',names:['One','Two','Three','Four'],seconds:10,bans:[]}:{phase:'idle'};
      return Response.json(result);
    };`,
  });
  await b.send('Page.reload', { ignoreCache: true });
  await b.wait(
    "document.body?.dataset.ready==='true' && !document.querySelector('#rankOpen').disabled",
  );
  await b.click('#rankOpen');
  await b.wait("!document.querySelector('#rankChoices').hidden");
  await b.click('[data-queue="teams"]');
  await b.wait("document.querySelectorAll('#rankMaps button').length===6");
  await b.click('#rankMaps button');
  await b.wait("window.voted===0 && document.querySelector('#rankMaps button').disabled");
  await b.click('#flowBack');
  await b.wait("window.cancelled && !document.querySelector('#homePanel').hidden");
  await b.assert(
    "document.querySelector('#rankProfile').textContent.includes('1020') && document.querySelector('#playMenu').textContent.includes('Casual play')",
    'Signed-in home shows ladder ratings and casual play',
  );
  await b.js('window.finalReplay=' + JSON.stringify(final));
  await b.click('#rankOpen');
  await b.wait(
    "!document.querySelector('#overlay').hidden && !document.querySelector('#matchStandings').hidden && !document.querySelector('#rankAgain').hidden",
  );
  await b.assert(
    "document.querySelectorAll('#matchStandings .match-winner').length===2 && document.querySelector('#resultText').textContent.includes('+16') && document.querySelector('#matchStandings').textContent.includes('2 KOs')",
    'Winning teammates celebrate and the results show Elo and KOs',
  );
  await b.click('#rankAgain');
  await b.wait(
    "window.left && !document.querySelector('#rankedPanel').hidden && document.querySelector('#rankStatus').textContent.includes('2v2')",
  );
  if (b.errors.length) throw Error(b.errors.join('\n'));
  console.log('Ranked menu, team queue, map veto and cancellation passed');
} finally {
  b.close();
}
