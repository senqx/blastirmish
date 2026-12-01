// Sound checks: listen to what actually reaches the speakers (an analyser is
// tapped onto every connection to the audio destination) and verify that
// menus and matches make sound, the sliders work, and nothing clips.
import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/audio');
const TAP = `(()=>{
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode && !window.meter) {
      window.meter = target.context.createAnalyser();
      window.meter.fftSize = 2048;
      connect.call(this, window.meter);
    }
    return connect.call(this, target, ...rest);
  };
  window.listen = ms => new Promise(done => {
    const buf = new Float32Array(2048);
    let peak = 0, sum = 0, n = 0;
    const t = setInterval(() => {
      window.meter.getFloatTimeDomainData(buf);
      for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; }
    }, 20);
    setTimeout(() => { clearInterval(t); done({ peak, rms: Math.sqrt(sum / n) }); }, ms);
  });
})()`;
const slide = (id, value) =>
  b.js(
    `(()=>{const s=document.querySelector('#${id}');s.value='${value}';s.dispatchEvent(new Event('input'));s.dispatchEvent(new Event('change'));})()`,
  );
try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: TAP });
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1200,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Listener');
  await b.click('#playMenu');
  await b.wait('!!window.meter');
  const menu = await b.js('listen(5000)');
  console.log('menu music', menu);
  if (!(menu.rms > 0.006)) throw new Error('Menu music plays after the first tap');

  await b.js("document.querySelector('#flowBack').click()");
  await b.click('#menuSettings');
  await b.assert(
    "document.querySelectorAll('.music-volume').length===2 && document.querySelectorAll('.sound-volume').length===2",
    'Music and Sound sliders appear in both settings pages',
  );
  await slide('menuMusicVolume', 0);
  await b.delay(400);
  const muted = await b.js('listen(1000)');
  console.log('music at 0', muted);
  if (!(muted.rms < menu.rms * 0.1)) throw new Error('Music slider silences the music');
  await b.assert(
    "localStorage.getItem('blastirmish.musicVolume')==='0' && document.querySelector('#pauseMusicVolume').value==='0'",
    'Music volume is remembered and mirrored',
  );
  await slide('menuMusicVolume', 60);

  await b.js("document.querySelector('#flowBack').click()");
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js("for(let i=0;i<3;i++)document.querySelector('#botPlus').click()");
  await b.click('#launchMatch');
  await b.js("(async()=>{window.readState=(await import('/engine/bridge.mjs')).readState;})()");
  await b.wait('readState().time > .1');
  await b.js("window.dispatchEvent(new KeyboardEvent('keydown',{key:' '}))");
  // The arena loop, bomb placement and the first explosions.
  const match = await b.js('listen(4000)');
  console.log('match', match);
  if (!(match.rms > 0.01)) throw new Error('Matches play music and effects');
  if (!(match.peak < 1)) throw new Error('The mix never clips');
  await b.click('#pause');
  await b.delay(500);
  const paused = await b.js('listen(1000)');
  console.log('paused', paused);
  if (!(paused.rms > 0.0005 && paused.rms < match.rms * 0.6))
    throw new Error('Pause ducks the music');
  if (b.errors.length) throw new Error(b.errors.join('\n'));
  console.log('Audio browser checks passed');
} finally {
  b.close();
}
