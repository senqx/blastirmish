import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/lobby');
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
  await b.send('Page.navigate', { url: 'about:blank' });
  await b.delay(200);
  b.errors.length = 0;
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  // No nickname saved yet: entering a lobby asks for one first.
  await b.js("localStorage.removeItem('blastirmish.nickname')");
  await b.send('Page.reload');
  await b.wait("document.body?.dataset.ready==='true'");
  await b.js("(async()=>window.readState=(await import('/engine/bridge.mjs')).readState)()");
  await b.assert(
    "!document.querySelector('#nicknamePanel').hidden && document.body.classList.contains('in-menu')",
    'Without a saved nickname, the game asks for one before the main menu',
  );
  await b.js(
    "document.querySelector('#nickname').value='<Guest>';document.querySelector('#nicknameForm').requestSubmit()",
  );
  await b.wait("!document.querySelector('#homePanel').hidden");
  await b.assert(
    "document.querySelector('#rematch').hidden",
    'Main menu has no redundant bot shortcut',
  );
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.assert(
    "document.querySelectorAll('.lobby-slot').length===4 && document.querySelector('[data-seat=\"0\"] .leader-crown') && document.querySelectorAll('.lobby-slot.empty').length===3",
    'Four cards start with the crowned creator and three empty slots',
  );
  await b.assert(
    "(()=>{const s=getComputedStyle(document.querySelector('#botSkill'));return s.paddingLeft==='0px'&&s.paddingRight==='0px'&&s.borderLeftWidth==='0px'&&document.querySelector('#botSkill').step==='1';})()",
    'The skill slider has no inset (the thumb reaches the end at 110%) and moves in 1% steps',
  );
  await b.assert(
    "document.querySelector('#launchMatch').disabled && document.querySelector('#lobbyCount').textContent==='1 / 4 players'",
    'Solo lobby cannot start',
  );
  await b.assert(
    "document.querySelector('.arena-slide.selected').dataset.arena==='4' && document.querySelector('#arenaPrev').disabled",
    'Classic is the default arena',
  );
  await b.js("document.querySelector('#botPlus').click()");
  await b.assert(
    "!document.querySelector('#launchMatch').disabled && document.querySelector('#lobbyCount').textContent==='2 / 4 players'",
    'Adding one bot enables a 1v1 match',
  );
  await b.click('[data-arena="2"]');
  await b.click('#launchMatch');
  await b.wait('readState().time>.1');
  await b.assert(
    "readState().arena==='ice' && Array.isArray(readState().iceDamage) && readState().players.filter(p=>p.active).length===2",
    'Ice 1v1 uses exactly the lobby participants',
  );
  await b.assert(
    "document.querySelector('#players').textContent.includes('<Guest>') && !document.querySelector('#players guest')",
    'Nicknames render as plain text',
  );
  await b.assert(
    "getComputedStyle(document.querySelector('.volcano-backdrop')).visibility==='hidden' && !!document.querySelector('.theme-scenery')",
    'Nonvolcano arena uses its own scenery',
  );
  await b.screenshot('ice-1v1.png');
  await b.click('#pause');
  await b.click('#leaveMatch');
  await b.click('#confirmLeave');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js("for(let i=0;i<3;i++)document.querySelector('#botPlus').click();");
  await b.js("document.querySelector('[data-mode=teams]').click()");
  await b.assert(
    "!document.querySelector('#launchMatch').disabled",
    'One human and three bots form balanced 2v2',
  );
  await b.js('(()=>{document.querySelector(\'[data-team="3"]\').click();})()');
  await b.assert(
    "document.querySelector('#launchMatch').disabled",
    'Unbalanced teams cannot start',
  );
  await b.js('(()=>{document.querySelector(\'[data-team="3"]\').click();})()');
  await b.click('[data-arena="3"]');
  await b.click('#launchMatch');
  await b.wait('readState().time>.1');
  await b.assert(
    "readState().arena==='lab' && readState().teamMode && readState().conveyors.length>0",
    'Lab 2v2 crosses the WASM boundary',
  );
  await b.screenshot('lab-2v2.png');
  await b.click('#pause');
  await b.click('#leaveMatch');
  await b.click('#confirmLeave');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js("for(let i=0;i<3;i++)document.querySelector('#botPlus').click();");
  await b.click('[data-arena="1"]');
  await b.click('#launchMatch');
  await b.wait('readState().time>.1');
  await b.assert(
    "readState().arena==='jungle' && readState().doors.length===8 && readState().spikes.length>0",
    'Wildgrove exposes its one-way doors and spike traps',
  );
  await b.screenshot('jungle.png');
  await b.click('#pause');
  await b.click('#leaveMatch');
  await b.click('#confirmLeave');
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await b.screenshot('main-menu-phone.png');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js("for(let i=0;i<3;i++)document.querySelector('#botPlus').click();");
  await b.screenshot('lobby-phone.png');
  await b.assert(
    "document.querySelector('.arena-slide').dataset.arena==='4'",
    'Classic is first in the arena carousel',
  );
  await b.assert(
    "(()=>{const card=document.querySelector('#lobbyPanel'),track=document.querySelector('#arenaTrack'),heights=[...document.querySelectorAll('[data-arena]')].map(a=>{a.click();return card.getBoundingClientRect().height;});document.querySelector('[data-arena=\"4\"]').click();return new Set(heights).size===1 && track.scrollWidth>track.clientWidth;})()",
    'Switching arenas keeps the lobby height unchanged',
  );
  await b.js("document.querySelector('#arenaNext').click()");
  await b.wait("document.querySelector('.arena-slide.selected').dataset.arena==='0'");
  await b.assert(
    "(()=>{const card=document.querySelector('.flow-card');return card.scrollHeight<=card.clientHeight+1 && [...document.querySelectorAll('.lobby-slot,#launchMatch,#botPlus')].every(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;});})()",
    'The whole phone lobby fits one screen without scrolling',
  );
  await b.js(
    "document.querySelector('.flow-card').scrollTop=600;document.querySelector('#flowBack').click();",
  );
  await b.assert(
    "document.querySelector('.flow-card').scrollTop===0",
    'A newly opened menu page starts at its top',
  );
  await b.assert('document.documentElement.scrollWidth<=390', 'Phone lobby fits the width');
  if (b.errors.length) throw new Error(b.errors.join('\n'));
  console.log('Lobby/browser checks passed');
} finally {
  if (b.errors.length) console.log(b.errors);
  b.close();
}
