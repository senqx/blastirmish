import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/menu');
try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  await b.send('Page.navigate', { url: 'about:blank' });
  await b.delay(200);
  b.errors.length = 0;
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1200,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18810' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Explorer');
  await b.js(
    "(async()=>{window.readState=(await import('/engine/bridge.mjs')).readState;window.info=()=>fetch('/api/info').then(r=>r.json());})()",
  );
  await b.assert(
    "document.querySelector('#opening').hidden && !document.querySelector('#homePanel').hidden && !document.querySelector('#playMenu').hidden",
    'Logo opening finishes at the main menu',
  );
  await b.assert(
    "(()=>{const button=document.querySelector('#playMenu'),r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()",
    'Foreground Play button is visible and receives pointer input',
  );
  await b.assert(
    "getComputedStyle(document.querySelector('.stage')).visibility==='hidden' && getComputedStyle(document.querySelector('.menu-backdrop')).display!=='none'",
    'Menu has its own animated background and no arena',
  );
  await b.screenshot('main-menu.png');
  await b.js("document.querySelector('#menuSettings').click()");
  await b.assert(
    "!document.querySelector('#menuSettingsPanel').hidden",
    'Settings opens from the main menu',
  );
  await b.js("document.querySelector('#menuReduceMotion').click()");
  await b.assert(
    "document.querySelector('#menuReduceMotion').checked===document.querySelector('#reduceMotion').checked",
    'Main and pause settings share the motion preference',
  );
  await b.assert(
    "document.querySelector('#currentName').textContent==='Explorer'",
    'Settings shows the current nickname',
  );
  await b.js("document.querySelector('#renameButton').click()");
  await b.assert(
    "!document.querySelector('#nicknamePanel').hidden && !document.querySelector('#flowBack').hidden && document.querySelector('#enterLobby').textContent==='Save'",
    'Change opens the nickname page with a way back',
  );
  await b.js(
    "document.querySelector('#nickname').value='Renamed';document.querySelector('#nicknameForm').requestSubmit()",
  );
  await b.assert(
    "!document.querySelector('#menuSettingsPanel').hidden && document.querySelector('#currentName').textContent==='Renamed' && localStorage.getItem('blastirmish.nickname')==='Renamed'",
    'Renaming saves the new nickname and returns to Settings',
  );
  await b.js(
    "document.querySelector('#renameButton').click();document.querySelector('#nickname').value='Explorer';document.querySelector('#nicknameForm').requestSubmit()",
  );
  await b.js(
    "document.querySelector('#flowBack').click();document.querySelector('#playMenu').click()",
  );
  await b.assert(
    "!document.querySelector('#playPanel').hidden && !document.querySelector('#createLobby').disabled",
    'Play opens a separate scene with three routes',
  );
  await b.screenshot('play-options.png');
  await b.js(
    "(()=>{const original=window.fetch;window.fetch=async(...args)=>{if(args[0]==='/api/info')await new Promise(r=>setTimeout(r,250));return original(...args);};window.restoreFetch=()=>window.fetch=original;document.querySelector('#createLobby').click();document.querySelector('#flowBack').click();})()",
  );
  await b.delay(500);
  await b.assert(
    "!document.querySelector('#homePanel').hidden && document.querySelector('#lobbyPanel').hidden",
    'Back cancels a pending host entry without reopening the lobby',
  );
  await b.js('restoreFetch()');
  await b.js(
    "document.querySelector('#playMenu').click();document.querySelector('#createLobby').click()",
  );
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.assert(
    "document.querySelectorAll('.lobby-slot.occupied').length===1",
    'Host creates a lobby with three empty slots',
  );
  await b.assert(
    '(async()=>!(await info()).engineRunning)()',
    'Creating a host lobby does not start a native game engine',
  );
  await b.js("document.querySelector('#botPlus').click()");
  await b.wait("!document.querySelector('#launchMatch').disabled");
  await b.js("document.querySelector('#launchMatch').click()");
  await b.wait(
    "readState()?.players.filter(p=>p.active).length===2 && !document.body.classList.contains('in-menu')",
  );
  await b.assert(
    '(async()=>!(await info()).engineRunning)()',
    'Host plus bots starts offline without a native multiplayer engine',
  );
  await b.js(
    "document.querySelector('#confirmLeave').click();document.querySelector('#playMenu').click();document.querySelector('#createLobby').click()",
  );
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.click('#botPlus');
  await b.wait("!document.querySelector('#lobbyBadge').disabled");
  await b.click('#lobbyBadge');
  await b.wait(
    "(document.querySelector('#lobbyBadge').getAttribute('aria-checked')==='false') && !document.querySelector('#lobbyBadge').disabled",
  );
  await b.assert(
    "(async()=>!(await fetch('/api/discover').then(r=>r.json())).servers.length)()",
    'Bots-only rooms are withdrawn from LAN discovery',
  );
  await b.click('#lobbyBadge');
  await b.wait(
    "!(document.querySelector('#lobbyBadge').getAttribute('aria-checked')==='false') && !document.querySelector('#lobbyBadge').disabled",
  );
  await b.assert(
    "document.querySelector('#botCount').textContent==='1'",
    'Reopening on LAN preserves the lineup',
  );
  await b.click('#lobbyBadge');
  await b.wait(
    "(document.querySelector('#lobbyBadge').getAttribute('aria-checked')==='false') && !document.querySelector('#lobbyBadge').disabled",
  );
  await b.click('#botPlus');
  await b.click('#botPlus');
  await b.js(
    "document.querySelector('[data-mode=teams]').click();document.querySelector('#launchMatch').click()",
  );
  await b.wait("readState()?.teamMode===true && !document.body.classList.contains('in-menu')");
  await b.assert(
    '(async()=>!(await info()).engineRunning)()',
    'Offline team battle also stays offline',
  );
  await b.js(
    "document.querySelector('#confirmLeave').click();document.querySelector('#playMenu').click();document.querySelector('#connectPlay').click()",
  );
  await b.wait("!document.querySelector('#refreshServers').disabled");
  await b.assert(
    "document.querySelector('#serverList').children.length===0",
    'LAN search handles no open lobbies',
  );
  await b.js(
    "(async()=>{window.peer=await fetch('/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nickname:'Nearby host',version:(await import('/version.mjs')).VERSION})}).then(r=>r.json());document.querySelector('#refreshServers').click();})()",
  );
  await b.wait("document.querySelector('#serverList').children.length===1");
  await b.assert(
    "document.querySelector('#serverList').textContent.includes('Nearby host')",
    'LAN discovery lists a real advertised lobby',
  );
  await b.screenshot('discovery.png');
  await b.js("document.querySelector('#serverList button').click()");
  await b.wait("document.querySelector('#lobbyCount').textContent==='2 / 4 players'");
  await b.assert(
    "document.querySelector('#launchMatch').disabled",
    'Connecting joins as a guest and waits for the leader',
  );
  await b.js(
    "document.querySelector('#flowBack').click();(async()=>fetch('/api/leave',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+peer.token},body:'{}'}))()",
  );
  await b.delay(400);
  await b.js("document.querySelector('#flowBack').click()");
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await b.screenshot('phone-main-menu.png');
  await b.assert(
    "document.documentElement.scrollWidth<=390 && document.querySelector('#playMenu').getBoundingClientRect().height>=60",
    'Phone main menu fits with large touch targets',
  );
  await b.js("document.querySelector('#playMenu').click()");
  await b.screenshot('phone-play-options.png');
  await b.assert(
    "document.querySelector('#sandboxPlay').getBoundingClientRect().bottom<844",
    'All three play routes fit on a phone',
  );
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18810/?connect=1' });
  await b.wait("document.querySelector('#discoveryStatus')?.textContent.includes('newer version')");
  await b.assert(
    "document.querySelector('#lobbyPanel').hidden",
    'Unversioned handoff from a legacy app cannot reserve a seat',
  );
  if (b.errors.length) throw Error(b.errors.join('\n'));
  console.log('Main menu, offline play and LAN discovery checks passed');
} finally {
  b.close();
}
