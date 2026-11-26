import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/lan');
try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 940,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', { url: 'about:blank' });
  await b.delay(400);
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18810' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.click('#playMenu');
  await b.click('#hostPlay');
  await b.js(
    "document.querySelector('#nickname').value='Host';document.querySelector('#nicknameForm').requestSubmit()",
  );
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.assert("document.querySelector('#chooseMap').disabled", 'LAN host alone cannot start');
  await b.js(
    "(()=>{const frame=document.createElement('iframe');frame.id='peer';frame.src='/';frame.style='position:fixed;right:0;top:0;width:360px;height:800px;z-index:50';document.body.append(frame);})()",
  );
  await b.wait("document.querySelector('#peer')?.contentDocument.body?.dataset.ready==='true'");
  await b.js(
    "(()=>{const d=document.querySelector('#peer').contentDocument;d.querySelector('#lanPlay').click();d.querySelector('#nickname').value='Guest';d.querySelector('#nicknameForm').requestSubmit();})()",
  );
  await b.wait("document.querySelector('#lobbyCount').textContent==='2 / 4 players'");
  await b.js(
    "document.querySelector('#gameMode').value='ffa';document.querySelector('#gameMode').dispatchEvent(new Event('change'))",
  );
  await b.wait("!document.querySelector('#chooseMap').disabled");
  await b.assert(
    "document.querySelector('#peer').contentDocument.querySelector('#chooseMap').disabled",
    'Guest waits for host selection',
  );
  await b.js('document.querySelector(\'[data-leader="1"]\').click()');
  await b.wait(
    "document.querySelector('[data-seat=\"1\"] .leader-crown') && !document.querySelector('#peer').contentDocument.querySelector('#chooseMap').disabled",
  );
  await b.assert(
    "document.querySelector('#chooseMap').disabled && document.querySelectorAll('[data-leader]').length===0",
    'Crown transfer revokes the old leader’s controls',
  );
  await b.js(
    "document.querySelector('#peer').contentDocument.querySelector('[data-leader=\"0\"]').click()",
  );
  await b.wait(
    "!document.querySelector('#chooseMap').disabled && document.querySelector('[data-seat=\"0\"] .leader-crown')",
  );
  await b.js(
    "(async()=>{const {RemoteArena}=await import('/network.mjs');const tick=RemoteArena.prototype.tick;RemoteArena.prototype.tick=function(...args){tick.apply(this,args);window.lanState=this;};await document.querySelector('#peer').contentWindow.eval(`(async()=>{const {RemoteArena}=await import('/network.mjs');const tick=RemoteArena.prototype.tick;RemoteArena.prototype.tick=function(...args){tick.apply(this,args);window.lanState=this;};})()`);})()",
  );
  await b.js(
    "document.querySelector('#chooseMap').click();document.querySelector('[data-arena=\"3\"]').click();document.querySelector('#launchMatch').click()",
  );
  await b.wait(
    "window.lanState?.time>.1 && document.querySelector('#peer').contentWindow.lanState?.time>.1",
  );
  await b.assert(
    "window.lanState.arena==='lab' && document.querySelector('#peer').contentWindow.lanState.arena==='lab' && window.lanState.players.filter(p=>p.active).length===2",
    'Two LAN browsers enter the same human-only Lab match',
  );
  await b.assert(
    "document.querySelector('#players').textContent.includes('Guest') && document.querySelector('#peer').contentDocument.querySelector('#players').textContent.includes('Host')",
    'Both browsers display the shared guest names',
  );
  await b.js(
    "document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:'a',code:'KeyA'}))",
  );
  await b.delay(150);
  await b.js(
    "document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keyup',{key:'a',code:'KeyA'}))",
  );
  await b.wait('window.lanState.players[1].x<13');
  await b.assert('window.lanState.players[0].x===1', 'Guest movement controls its own C++ player');
  await b.js(
    "document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space'}));document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space'}))",
  );
  await b.wait('window.lanState.bombs.some(b=>b.owner===1)');
  await b.js("document.querySelector('#pause').click()");
  await b.wait("!document.querySelector('#pauseMenu').hidden");
  const time = await b.js('window.lanState.time');
  await b.delay(150);
  await b.assert(
    `window.lanState.time===${time}`,
    'Host pause freezes authoritative LAN simulation',
  );
  await b.screenshot('two-clients.png');
  await b.js(
    "document.querySelector('#peer').contentDocument.querySelector('#confirmLeave').click()",
  );
  await b.wait('!window.lanState.players[1].alive');
  await b.assert(
    "document.querySelector('#peer').contentDocument.body.classList.contains('in-menu')",
    'Guest can leave a paused LAN match',
  );
  await b.js(
    "document.querySelector('#confirmLeave').click();document.querySelector('#peer').remove()",
  );
  if (b.errors.length) throw new Error(b.errors.join('\n'));
  console.log('LAN browser checks passed');
} finally {
  try {
    await b.js(
      "document.querySelector('#peer')?.contentDocument.querySelector('#confirmLeave')?.click();document.querySelector('#confirmLeave')?.click();document.querySelector('#peer')?.remove()",
    );
    await b.delay(200);
  } catch {}
  if (b.errors.length) console.log(b.errors);
  b.close();
}
