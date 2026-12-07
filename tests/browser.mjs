import fs from 'node:fs/promises';
import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser(
  process.env.BLAST_CHROME_URL || 'http://127.0.0.1:18801',
  'build-browser',
);
try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  await b.send('Page.navigate', { url: 'about:blank' });
  await b.wait("location.href==='about:blank'");
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 1200,
    height: 940,
    deviceScaleFactor: 1,
    mobile: false,
  });
  // Chrome delivers synthetic touches only if touch emulation is on at load.
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await b.send('Page.navigate', { url: process.env.BLAST_STATIC_URL || 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  // First launch: the nickname is asked once, before the main menu.
  await b.assert(
    `(async()=>{
    const {RemoteArena}=await import('/network.mjs');
    const client={seat:0,lastInput:'1,0',input(x,y){this.lastInput=x+','+y}};
    const state={time:1,round:1,grid:[Array(8).fill('floor')],bombs:[],fire:[],
      players:[{id:0,x:2,y:0,speed:6.25,alive:true}]};
    const arena=new RemoteArena(state,client);
    arena.pending={...state,time:1.04,players:[{...state.players[0],x:2.24}]};arena.sync();
    const p=arena.players[0],start=arena.motion[0].since;
    const samples=[0,10,20,30,40].map(ms=>arena.position(p,start+ms)[0]);
    if(samples.some((x,i)=>i>1&&Math.abs(x-samples[i-1]-(samples[1]-samples[0]))>.00001))return false;
    arena.motion[0].since-=100;
    const before=arena.position(p,performance.now())[0];
    arena.move(0,-1,0);
    return before>p.x && before===arena.position(p,performance.now())[0] && p.x===2.24;
  })()`,
    'LAN sprite moves evenly between snapshots and does not rewind on reversal',
  );
  await b.js("localStorage.removeItem('blastirmish.nickname')");
  await b.send('Page.reload');
  await b.wait("document.body?.dataset.ready==='true'");
  await b.assert(
    "!document.querySelector('#nicknamePanel').hidden && document.querySelector('#flowBack').hidden && document.querySelector('#nickname').value.length>0",
    'First launch asks for a nickname once, prefilled with a random one',
  );
  await b.js(
    "document.querySelector('#nickname').value='Nova';document.querySelector('#nicknameForm').requestSubmit()",
  );
  await b.wait("!document.querySelector('#tutorialPanel').hidden");
  await b.click('#tutorialDone');
  await b.send('Page.reload');
  await b.wait(
    "document.body?.dataset.ready==='true' && !document.querySelector('#homePanel').hidden",
  );
  await b.click('#openTutorial');
  await b.assert(
    "!document.querySelector('#tutorialPanel').hidden",
    'Tutorial opens automatically once and can be reopened',
  );
  await b.click('#flowBack');
  await b.wait("!document.querySelector('#homePanel').hidden");
  await b.js(
    "(async()=>{window.readState=(await import('/engine/bridge.mjs')).readState;window.startLocal=async()=>{document.querySelector('#playMenu').click();document.querySelector('#createLobby').click();while(document.querySelector('#lobbyPanel').hidden)await new Promise(r=>setTimeout(r,10));for(let i=0;i<3;i++)document.querySelector('#botPlus').click();document.querySelector('[data-arena=\"0\"]').click();document.querySelector('#launchMatch').click();};})()",
  );
  await b.assert(
    "!document.querySelector('#overlay').hidden && !document.querySelector('#homePanel').hidden && !document.querySelector('#playMenu').hidden && !document.querySelector('#menuSettings').hidden",
    'Main menu offers Play and Settings',
  );
  await b.assert(
    "document.body.classList.contains('in-menu') && getComputedStyle(document.querySelector('.stage')).visibility==='hidden' && getComputedStyle(document.querySelector('#clock')).visibility==='hidden'",
    'Main menu hides the arena and gameplay HUD',
  );
  await b.assert(
    `(async()=>{const factory=(await import('/engine/skirmish.mjs')).default;const w=await factory();w._game_select_map(2,150);w._game_tick(.5);const a=JSON.parse(w.UTF8ToString(w._game_state()));w._game_select_map(2,-5);const b=JSON.parse(w.UTF8ToString(w._game_state()));return a.skill===110 && b.skill===0 && a.players.every(q=>q.speed===6.25 && q.range===2 && q.capacity===1);})()`,
    'Engine clamps bot skill to 0-110% and keeps starting abilities equal',
  );
  // Bot planning cost per simulation step at the most demanding skill.
  const profile = await b.js(
    `(async()=>{const factory=(await import('/engine/skirmish.mjs')).default;const w=await factory();w._game_select_map(0,110);const samples=[];for(let i=0;i<1800;i++){if(i%600===0)w._game_select_map(0,110);const start=performance.now();w._game_tick(1/120);samples.push(performance.now()-start);}samples.sort((a,b)=>a-b);return {samples:samples.length,medianMs:samples[900],p95Ms:samples[1710],maxMs:samples.at(-1)};})()`,
  );
  await fs.writeFile('build-browser/bot-runtime.json', JSON.stringify(profile, null, 2) + '\n');

  await b.js('document.querySelector(\'[data-layout="1"]\').click()');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js(
    "for(let i=0;i<3;i++)document.querySelector('#botPlus').click();const s=document.querySelector('#botSkill');s.value='110';s.dispatchEvent(new Event('input'));s.dispatchEvent(new Event('change'))",
  );
  await b.click('[data-arena="0"]');
  await b.click('#launchMatch');
  await b.assert(
    "document.querySelector('#countdown').textContent==='3' && !document.querySelector('#countdown').hidden && readState().time===0",
    'A 3-2-1 countdown holds the round before play starts',
  );
  await b.wait('readState().time > .1');
  await b.assert(
    "readState().layout==='small' && readState().grid.flat().filter(t=>t!=='void').length===63 && readState().players[0].x===3 && readState().players[0].y===3",
    'Small layout has a 9 by 7 island and inset spawns',
  );
  await b.assert('readState().skill===110', 'The bot skill slider reaches the C++ engine');
  await b.screenshot('volcano-small.png');
  await b.click('#pause');
  await b.wait("!document.querySelector('#pauseMenu').hidden");
  await b.assert(
    "getComputedStyle(document.querySelector('.stage')).visibility==='visible' && ['resume','settings','howToPlay','leaveMatch'].every(id=>document.getElementById(id))",
    'Pause preserves the arena and offers the confirmed actions',
  );
  await b.click('#settings');
  await b.assert(
    "!document.querySelector('#settingsPanel').hidden && !document.querySelector('#pauseMenu').hidden",
    'Settings stays inside the paused match',
  );
  await b.click('#pauseBack');
  await b.click('#leaveMatch');
  await b.assert(
    "!document.querySelector('#leavePanel').hidden && !document.body.classList.contains('in-menu')",
    'Leaving requires confirmation',
  );
  await b.click('#confirmLeave');
  await b.wait(
    "!document.querySelector('#overlay').hidden && !document.querySelector('#homePanel').hidden",
  );
  await b.assert(
    "document.body.classList.contains('in-menu') && getComputedStyle(document.querySelector('.stage')).visibility==='hidden'",
    'Leaving a match clears the visible arena',
  );
  const menuTime = await b.js('readState().time');
  await b.delay(150);
  await b.assert(`readState().time===${menuTime}`, 'Returning to the main menu stops gameplay');
  await b.js('document.querySelector(\'[data-layout="1"]\').click()');
  await b.screenshot('main-menu.png');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js("for(let i=0;i<3;i++)document.querySelector('#botPlus').click()");
  await b.click('[data-arena="0"]');
  await b.click('#launchMatch');
  await b.wait('readState().time > .1');
  await b.assert(
    "readState().arena==='volcano' && readState().layout==='small'",
    'Menu map selection reaches the C++ engine',
  );
  await b.assert(
    "(()=>{const r=document.querySelector('#clock').getBoundingClientRect();return Math.abs(r.left+r.width/2-innerWidth/2)<1})()",
    'Clock is centered on the screen',
  );
  await b.js(
    `(()=>{window.botMoved=[false,false,false];function sample(){for(const p of readState().players.slice(1))if(Math.hypot(p.x-(p.id===3?2:12),p.y-(p.id===1?2:10))>.1)botMoved[p.id-1]=true;if(!botMoved.every(Boolean))requestAnimationFrame(sample);}sample();})()`,
  );
  await b.assert(
    "document.querySelector('#speedValue').textContent==='100%' && document.querySelector('#blastValue').textContent==='2 tiles'",
    'Attribute HUD shows starting speed and blast range',
  );
  await b.assert(
    "document.querySelectorAll('#speedCells i.filled').length===1 && document.querySelectorAll('#speedCells i').length===5 && document.querySelectorAll('#bombCells i').length===3 && document.querySelector('#speedMax').hidden",
    'Each stat shows one cell per level, filled as power-ups are collected',
  );
  await b.assert(
    'readState().players.every(p=>p.range===2 && p.capacity===1 && p.speed===6.25)',
    'Equal starting abilities from C++',
  );
  await b.assert(
    'Math.abs(readState().rules.step-1/120)<1e-12',
    'Engine supplies the fixed 120 Hz step',
  );
  await b.assert(
    'readState().grid.length===13 && readState().grid[0].length===15',
    'Expanded playable map crosses WASM boundary',
  );
  await b.assert(
    "getComputedStyle(document.querySelector('#board')).clipPath.includes('crater-lake') && document.querySelector('.crater-lip')",
    'Lava and crater rim use a coordinated shoreline',
  );
  await b.assert(
    'readState().arena && readState().layout && Array.isArray(readState().warnings)',
    'Map identity and hazard warnings cross WASM boundary',
  );
  await b.assert('readState().rules.hazardStart===80', 'Final map hazard starts at 80 seconds');
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
  await b.wait(
    '(window.fractionalObserved=readState().players[0].x>2.01 && Math.abs(readState().players[0].x-Math.round(readState().players[0].x))>.001)',
  );
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
  await b.assert('readState().players[0].x>2', 'Keyboard moves the C++ player');
  await b.assert('window.fractionalObserved', 'Movement uses fractional tile positions');
  await b.delay(80);
  const stoppedX = await b.js('readState().players[0].x');
  await b.delay(150);
  await b.assert(`readState().players[0].x===${stoppedX}`, 'Releasing movement stops the player');
  await b.delay(500);
  await b.wait('botMoved.every(Boolean)');
  await b.assert('botMoved.every(Boolean)', 'All three bots move in the browser build');
  await b.key(' ', 'Space');
  await b.delay(50);
  await b.assert(
    'readState().bombs.filter(b=>b.owner===0).length===1',
    'Space places a bomb in the engine',
  );
  await b.key(' ', 'Space');
  await b.assert(
    'readState().bombs.filter(b=>b.owner===0).length===1',
    'Starting bomb capacity is enforced',
  );
  await b.key('p', 'KeyP');
  await b.delay(50);
  const time = await b.js('readState().time');
  await b.delay(300);
  await b.assert(`readState().time===${time}`, 'Pause freezes simulation');
  await b.screenshot('pause-menu.png');
  await b.key('p', 'KeyP');
  await b.delay(50);
  await b.screenshot('desktop.png');
  await b.delay(2450);
  await b.screenshot('elimination.png');
  await b.delay(500);
  await b.assert('readState().bombs.every(b=>b.owner!==0)', 'Placed bomb detonates');
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await b.assert('document.documentElement.scrollWidth<=390', 'Phone layout fits the viewport');
  await b.assert(
    "document.querySelector('#clock').getBoundingClientRect().bottom<=document.querySelector('#players').getBoundingClientRect().top",
    'Phone clock does not overlap score strip',
  );
  await b.screenshot('phone.png');
  // The decorated frame may bleed off-screen; every arena tile must stay visible.
  const arenaOnScreen =
    "(()=>{const g=readState().grid,r=document.querySelector('#board').getBoundingClientRect(),t=r.width/(g[0].length+2);const xs=g.flatMap(row=>row.flatMap((c,x)=>c==='void'?[]:[x])),ys=g.flatMap((row,y)=>row.some(c=>c!=='void')?[y]:[]);return r.left+(Math.min(...xs)+1)*t>=-.5&&r.left+(Math.max(...xs)+2)*t<=innerWidth+.5&&r.top+(Math.min(...ys)+1)*t>=-.5&&r.top+(Math.max(...ys)+2)*t<=innerHeight+.5;})()";
  await b.assert(
    "['.topbar','.attributes','.controls'].every(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+.5;})",
    'HUD is not clipped horizontally',
  );
  await b.assert(arenaOnScreen, 'Every arena tile is on screen');
  await b.assert(
    "['.attributes','#players','#dpad','#clock'].every(s=>getComputedStyle(document.querySelector(s)).userSelect==='none') && getComputedStyle(document.querySelector('#nickname')).userSelect==='text'",
    'Game text cannot be selected by a long press; text fields still can',
  );
  await b.assert(
    "document.querySelector('.attributes').getBoundingClientRect().bottom<=innerHeight && document.querySelector('#touchBomb').getBoundingClientRect().bottom<=innerHeight",
    'HUD and touch controls fit the phone screen',
  );
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 844,
    height: 390,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await b.assert(
    "document.querySelector('.attributes').getBoundingClientRect().bottom<=390 && document.querySelector('#touchBomb').getBoundingClientRect().right<=844 && document.querySelector('#touchBomb').getBoundingClientRect().left>422",
    'Landscape HUD and controls stay on screen',
  );
  await b.screenshot('landscape.png');
  await b.assert(arenaOnScreen, 'Landscape arena fills the screen height without clipping');
  await b.assert(
    "(()=>{const g=readState().grid,r=document.querySelector('#board').getBoundingClientRect(),t=r.width/(g[0].length+2),xs=g.flatMap(row=>row.flatMap((c,x)=>c==='void'?[]:[x])),left=r.left+(Math.min(...xs)+1)*t,right=r.left+(Math.max(...xs)+2)*t,box=s=>document.querySelector(s).getBoundingClientRect();return t>=28&&box('#players').right<=left&&box('#dpad').right<=left&&box('#pause').right<=left&&box('.attributes').left>=right&&box('#clock').left>=right&&box('#touchBomb').left>=right;})()",
    'Landscape HUD sits in the side columns beside large arena tiles',
  );
  await b.js("document.querySelector('#confirmLeave').click();window.startLocal()");
  // The engine keeps the previous match's clock until the new one starts.
  await b.wait("document.querySelector('#overlay').hidden && readState().time>.01");
  const arrow = name =>
    b.js(
      `(()=>{const r=document.querySelector('.dpad-${name}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`,
    );
  // Start from the default arrow pad (a saved setting may survive a failed run).
  const movement = mode =>
    b.js(
      `(()=>{const field=document.querySelector('#pauseMovement');field.value=${JSON.stringify(mode)};field.dispatchEvent(new Event('change'));})()`,
    );
  await movement('arrows');
  const right = await arrow('right'),
    down = await arrow('down');
  const padStart = await b.js('readState().players[0].x');
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: right.x, y: right.y, id: 1 }],
  });
  await b.delay(90);
  await b.assert(
    "document.querySelector('.dpad-right').classList.contains('pressed')",
    'Held arrow lights up',
  );
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: down.x, y: down.y, id: 1 }],
  });
  await b.assert(
    "document.querySelector('.dpad-down').classList.contains('pressed') && !document.querySelector('.dpad-right').classList.contains('pressed')",
    'Sliding the thumb switches arrows without lifting',
  );
  const bombButton = await b.js(
    "(()=>{const r=document.querySelector('#touchBomb').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()",
  );
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: down.x, y: down.y, id: 1 },
      { x: bombButton.x, y: bombButton.y, id: 2 },
    ],
  });
  await b.assert(
    "readState().bombs.some(b=>b.owner===0) && document.querySelector('.dpad-down').classList.contains('pressed')",
    'A second finger places a bomb while the first keeps holding an arrow',
  );
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: right.x, y: right.y, id: 1 },
      { x: bombButton.x, y: bombButton.y, id: 2 },
    ],
  });
  await b.delay(90);
  await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await b.delay(100);
  await b.assert(`readState().players[0].x>${padStart}`, 'Arrow pad moves along grid lanes');
  const padStop = await b.js('readState().players[0].x');
  await b.delay(100);
  await b.assert(
    `readState().players[0].x===${padStop}`,
    'Arrow release settles after brief friction',
  );
  await b.assert("!document.querySelector('.dpad-arrow.pressed')", 'Arrows clear on release');
  // Drag to move, from a fresh spawn (the tile to its right is always clear):
  // the landing point is the centre; sliding right walks right.
  await movement('drag');
  await b.assert(
    "document.body.dataset.movement==='drag' && getComputedStyle(document.querySelector('#dpad')).display==='none' && document.querySelector('#dragPad').getBoundingClientRect().width>0",
    'Drag to move replaces the arrow pad',
  );
  await b.assert(
    "(()=>{const pad=document.querySelector('#dragPad').getBoundingClientRect(),list=document.querySelector('#players').getBoundingClientRect();return pad.top>=list.bottom+8 && Math.abs((pad.top-list.bottom)-(innerHeight-pad.bottom))<3;})()",
    'The drag pad keeps the same gap below the score list as above the screen edge',
  );
  await b.js("document.querySelector('#confirmLeave').click();window.startLocal()");
  await b.wait(
    "document.querySelector('#overlay').hidden && document.querySelector('#countdown').hidden && readState().time>.01",
  );
  const pad = await b.js(
    "(()=>{const r=document.querySelector('#dragPad').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()",
  );
  const dragStart = await b.js('readState().players[0].x');
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: pad.x, y: pad.y, id: 3 }],
  });
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: pad.x + 40, y: pad.y + 4, id: 3 }],
  });
  await b.delay(120);
  const dragged = await b.js(
    `readState().players[0].x>${dragStart} && document.querySelector('#dragPad').classList.contains('active')`,
  );
  await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  if (!dragged) throw new Error('Sliding right from the landing point walks right');
  console.log('PASS Sliding right from the landing point walks right');
  await movement('joystick');
  await b.assert(
    "document.querySelector('#menuMovement').value==='joystick' && localStorage.getItem('blastirmish.movement')==='joystick'",
    'Joystick selection is saved and shared between settings screens',
  );
  const stick = await b.js(
    "(()=>{const r=document.querySelector('#dpad').getBoundingClientRect();return {x:r.left+r.width*.18,y:r.top+r.height/2}})()",
  );
  const beforeStick = await b.js('readState().players[0].x');
  await b.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...stick, id: 4 }],
  });
  await b.delay(100);
  await b.assert(
    `readState().players[0].x<${beforeStick} && parseFloat(document.querySelector('#dpad').style.getPropertyValue('--stick-x'))<0`,
    'Fixed joystick moves left on contact and its thumb follows',
  );
  await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await b.assert(
    "!document.querySelector('#dpad').style.getPropertyValue('--stick-x')",
    'Joystick recentres on release',
  );
  await movement('arrows');
  const art = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=480;canvas.height=240;const c=canvas.getContext('2d');v.lavaSurface(c,480,240,1);const floor=document.createElement('canvas');floor.width=480;floor.height=240;const f=floor.getContext('2d');f.fillStyle='#283440';f.fillRect(0,0,480,240);f.save();f.translate(20,45);v.lavaHoles(f,[[0,0],[1,0],[2,0],[0,1],[1,1],[2,1]]);f.restore();if(f.getImageData(80,100,1,1).data[3]!==0 || f.getImageData(80,51,1,1).data[3]!==255 || f.getImageData(80,164,1,1).data[3]!==0)throw Error('Hole must reveal lava, retain the visible south-facing wall, and hide the north-facing wall');c.drawImage(floor,0,0);v.floorCrack(c,230,50,.7);v.floorCrack(c,300,50,.3);for(let i=0;i<4;i++)v.explorer(c,250+i*52,180,i,['#5dd9c0','#f4b565','#b497f5','#ee879f'][i],1,{faceX:i===1?1:0,faceY:i===2?-1:1,pace:1,phase:1,leanX:i===1?1:0});return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile(
    'build-browser/holes-and-miners.png',
    Buffer.from(art.split(',')[1], 'base64'),
  );
  const toys = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=600;canvas.height=270;const c=canvas.getContext('2d');c.fillStyle='#293235';c.fillRect(0,0,600,270);for(let i=0;i<4;i++){v.mineBlock(c,30+i*70,25,i);v.mineCrate(c,30+i*70,100,i);v.explorer(c,380+i*50,65,i,['#5dd9c0','#f4b565','#b497f5','#ee879f'][i],1,{faceX:0,faceY:1,pace:0});v.explorer(c,380+i*50,135,i,['#5dd9c0','#f4b565','#b497f5','#ee879f'][i],1,{faceX:i%2?1:0,faceY:i%2?0:-1,pace:1,phase:1,leanX:i%2?1:0});}v.bomb(c,390,220,'#5dd9c0',1.7,2.5,.3,1);v.brokenCrate(c,180,220,3,.2);return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile(
    'build-browser/materials-and-toys.png',
    Buffer.from(toys.split(',')[1], 'base64'),
  );
  const collapse = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=520;canvas.height=250;const c=canvas.getContext('2d');c.fillStyle='#293235';c.fillRect(0,0,520,250);for(let row=0;row<3;row++)for(let col=0;col<5;col++){const x=20+col*100,y=10+row*80;c.save();c.translate(x,y);v.lavaSurface(c,60,60,1);v.fallingStone(c,0,0,23,col*.16,['floor','solid','fragile'][row]);c.restore();}return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile(
    'build-browser/collapse-debris.png',
    Buffer.from(collapse.split(',')[1], 'base64'),
  );
  const heat = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=520;canvas.height=210;const c=canvas.getContext('2d');c.fillStyle='#30393b';c.fillRect(0,0,520,210);for(let i=0;i<5;i++)v.coolingStone(c,15+i*100,20,i*.7);c.save();c.translate(0,100);v.lavaSurface(c,520,110,2);for(let i=0;i<5;i++)v.lavaSplash(c,45+i*100,75,i*.12,1);c.restore();return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile(
    'build-browser/lava-and-cooling.png',
    Buffer.from(heat.split(',')[1], 'base64'),
  );
  const connectedHeat = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=180;canvas.height=180;const c=canvas.getContext('2d');v.coolingStone(c,0,60,0,2);v.coolingStone(c,60,60,0,15);v.coolingStone(c,120,60,0,8);v.coolingStone(c,60,0,0,4);v.coolingStone(c,60,120,0,1);if(!c.getImageData(59,90,1,1).data[3] || !c.getImageData(61,90,1,1).data[3] || !c.getImageData(90,59,1,1).data[3])throw Error('Cooling trace has a disconnected join');return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile(
    'build-browser/connected-cooling.png',
    Buffer.from(connectedHeat.split(',')[1], 'base64'),
  );
  const cracks = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=360;canvas.height=110;const c=canvas.getContext('2d');c.fillStyle='#162127';c.fillRect(0,0,360,110);for(let i=0;i<4;i++){v.floorTile(c,20+i*80,20,i);v.floorCrack(c,20+i*80,20,[.15,.5,.75,.98][i]);}return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile('build-browser/crack-stages.png', Buffer.from(cracks.split(',')[1], 'base64'));
  const irregular = await b.js(
    `(async()=>{const v=await import('/visuals.mjs');const canvas=document.createElement('canvas');canvas.width=720;canvas.height=420;const c=canvas.getContext('2d');v.lavaSurface(c,720,420,2);const floor=document.createElement('canvas');floor.width=720;floor.height=420;const f=floor.getContext('2d');f.fillStyle='#293340';f.fillRect(0,0,720,420);v.lavaHoles(f,[[1,1],[2,1],[3,1],[1,2],[1,3],[2,3],[3,3],[3,2],[4,3],[5,3],[5,4],[6,4],[6,3],[6,2],[7,2],[8,2],[8,1],[9,1]]);if(f.getImageData(150,150,1,1).data[3]!==255)throw Error('Floor island was cut away');if(f.getImageData(120,90,1,1).data[3]!==0)throw Error('Connected interior has a tile seam');c.drawImage(floor,0,0);return canvas.toDataURL('image/png');})()`,
  );
  await fs.writeFile(
    'build-browser/irregular-holes.png',
    Buffer.from(irregular.split(',')[1], 'base64'),
  );

  await b.js("document.querySelector('#confirmLeave').click();window.startLocal()");
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA' });
  await b.wait('readState().time>.35');
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA' });
  await b.assert(
    "readState().players[0].alive && readState().grid[Math.round(readState().players[0].y)][Math.round(readState().players[0].x)]==='floor'",
    'Walking toward exposed lava stops on safe ground',
  );
  await b.js(
    `(async()=>{const {Arena}=await import('/engine/bridge.mjs');document.querySelector('#confirmLeave').click();window.startLocal();window.originalTick=Arena.prototype.tick;Arena.prototype.tick=function(dt){originalTick.call(this,dt);this.time=80;};})()`,
  );
  await b.wait("document.querySelector('#timerPhase').textContent==='SAFE TIME LEFT'");
  await b.assert(
    "document.querySelector('#timer').textContent==='01:00' && !document.querySelector('#hazardAlert').hidden && document.querySelector('#clock').classList.contains('danger')",
    'Collapse transition resets countdown and shows a clear warning',
  );
  await b.assert(
    "document.querySelector('#board').style.transform==='' && document.querySelector('.board-frame').style.transform.startsWith('translate') && document.querySelector('.crater-underlay path').getAttribute('stroke-width')==='24'",
    'Earthquake moves the complete scene with covered shoreline overlap',
  );
  await b.screenshot('hazard-countdown.png');
  await b.js(
    "(async()=>{const {Arena}=await import('/engine/bridge.mjs');Arena.prototype.tick=originalTick;document.querySelector('#confirmLeave').click();await window.startLocal();})()",
  );
  await b.wait("document.querySelector('#timerPhase').textContent==='UNTIL HAZARD'");
  await b.assert(
    "document.querySelector('#timer').textContent==='01:20' && document.querySelector('#hazardAlert').hidden",
    'New match resets clock and hazard warning',
  );
  await b.js(
    `(async()=>{const {Arena}=await import('/engine/bridge.mjs');document.querySelector('#confirmLeave').click();window.startLocal();Arena.prototype.tick=function(dt){originalTick.call(this,dt);this.result={winner:0,matchOver:false};for(const p of this.players.slice(1))p.alive=false;};})()`,
  );
  await b.wait(
    "document.querySelector('#resultTitle').textContent==='Nova wins the round' && document.querySelector('#overlay').hidden",
  );
  await b.delay(150);
  await b.assert(
    "document.querySelector('#overlay').hidden",
    'Winner celebrates before result panel appears',
  );
  await b.screenshot('winner-celebration.png');
  await b.wait("!document.querySelector('#overlay').hidden");
  await b.assert(
    "document.querySelector('#resultTitle').textContent==='Nova wins the round'",
    'Result panel appears after celebration',
  );
  await b.assert(
    "getComputedStyle(document.querySelector('#resultTitle span')).color === getComputedStyle(document.querySelector('.player[data-id=\"0\"] .player-name')).color",
    'Round winner uses their scoreboard color',
  );
  await b.assert(
    "document.querySelector('#mainMenu').hidden && getComputedStyle(document.querySelector('#resultText')).display==='none' && document.querySelector('#nextRound').textContent.startsWith('Round 2')",
    'Between rounds the card only names the winner and announces the next round',
  );
  // Leaving is offered by the pause menu once the next round is under way.
  await b.wait("document.querySelector('#overlay').hidden");
  await b.js(
    "document.querySelector('#pause').click();document.querySelector('#leaveMatch').click();document.querySelector('#confirmLeave').click();document.querySelector('#playMenu').click()",
  );
  await b.assert(
    "!document.querySelector('#createLobby').hidden && !document.querySelector('#createLobby').disabled && document.querySelector('#createLobby').getBoundingClientRect().height>0",
    'Create lobby is restored after leaving the results for the main menu',
  );
  await b.js(
    "(async()=>{const {Arena}=await import('/engine/bridge.mjs');Arena.prototype.tick=originalTick;document.querySelector('#confirmLeave').click();await window.startLocal();})()",
  );
  // Results continue automatically, and a finished match offers a rematch.
  const forceResult = result =>
    b.js(
      `(async()=>{const {Arena}=await import('/engine/bridge.mjs');Arena.prototype.tick=function(dt){originalTick.call(this,dt);this.result=${JSON.stringify(result)};for(const p of this.players.slice(1))p.alive=false;};})()`,
    );
  const restoreTick = () =>
    b.js("(async()=>{(await import('/engine/bridge.mjs')).Arena.prototype.tick=originalTick;})()");
  await b.js(
    "document.querySelector('#confirmLeave').click();document.querySelector('#playMenu').click();document.querySelector('#createLobby').click()",
  );
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.assert(
    "document.querySelector('#nicknamePanel').hidden && document.querySelector('#currentName').textContent==='Nova'",
    'The nickname is remembered: entering a match does not ask again',
  );
  await forceResult({ winner: 0, matchOver: false });
  await b.js('window.startLocal()');
  await b.wait(
    "!document.querySelector('#overlay').hidden && /^Round \\d starts in/.test(document.querySelector('#nextRound').textContent) && document.querySelector('#rematch').hidden",
  );
  await restoreTick();
  await b.wait(
    "document.querySelector('#overlay').hidden && !document.querySelector('#countdown').hidden",
  );
  await b.assert(
    "!document.body.classList.contains('in-menu') && /^[123]$/.test(document.querySelector('#countdown').textContent)",
    'The next round starts automatically after the result, with a countdown',
  );
  await forceResult({ winner: 0, matchOver: true, matchWinner: 0 });
  await b.wait(
    "!document.querySelector('#overlay').hidden && document.querySelector('#resultTitle').textContent==='Nova wins the match'",
  );
  await b.assert(
    "!document.querySelector('#rematch').hidden && document.querySelector('#nextRound').hidden && !document.querySelector('#toLobby') && !document.querySelector('#mainMenu').hidden",
    'A finished casual match offers rematch and main menu',
  );
  await restoreTick();
  await b.click('#rematch');
  await b.wait(
    "!document.querySelector('#lobbyPanel').hidden && !document.querySelector('#overlay').hidden",
  );
  await b.click('#launchMatch');
  await b.wait("document.querySelector('#overlay').hidden");
  await b.wait('readState().time > .1');
  await b.assert(
    "readState().arena==='volcano' && readState().players.filter(p=>p.active).length===4",
    'Rematch restarts with the same arena and lineup',
  );
  await b.key('Escape', 'Escape');
  await b.wait("!document.querySelector('#pauseMenu').hidden");
  await b.key('Escape', 'Escape');
  await b.wait("document.querySelector('#pauseMenu').hidden");
  await b.js('history.back()');
  await b.wait("!document.querySelector('#pauseMenu').hidden");
  await b.assert('history.state?.blastirmish===true', 'Escape and the back button pause the match');
  await b.click('#leaveMatch');
  await b.click('#confirmLeave');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.js('history.back()');
  await b.wait("!document.querySelector('#playPanel').hidden");
  await b.assert(
    "document.querySelector('#lobbyPanel').hidden",
    'The back button steps back through menu pages',
  );
  if (b.errors.length) throw new Error(b.errors.join('\n'));
  console.log('Browser/WASM checks passed');
} finally {
  b.close();
}
