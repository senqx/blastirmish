import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser(
  process.env.BLAST_CHROME_URL || 'http://127.0.0.1:18801',
  'build-browser/lan',
);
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
  await b.send('Page.navigate', { url: process.env.BLAST_TEST_URL || 'http://127.0.0.1:18810' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Host');
  await b.click('#playMenu');
  await b.js("import('/version.mjs').then(v=>window.buildVersion=v.VERSION)");
  await b.click('#createLobby');
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.assert("document.querySelector('#launchMatch').disabled", 'LAN host alone cannot start');
  await b.js(
    "(()=>{const frame=document.createElement('iframe');frame.id='peer';frame.src='/';frame.style='position:fixed;right:0;top:0;width:360px;height:800px;z-index:50';document.body.append(frame);})()",
  );
  await b.wait("document.querySelector('#peer')?.contentDocument.body?.dataset.ready==='true'");
  await b.js(
    "const guestDoc=document.querySelector('#peer').contentDocument;guestDoc.querySelector('#playMenu').click();guestDoc.querySelector('#connectPlay').click()",
  );
  await b.wait(
    "document.querySelector('#peer').contentDocument.querySelector('#serverList button')",
  );
  await b.js(
    "document.querySelector('#peer').contentDocument.querySelector('#serverList button').click()",
  );
  await b.wait("document.querySelector('#lobbyCount').textContent==='2 / 4 players'");
  await b.js("document.querySelector('[data-mode=ffa]').click()");
  await b.wait("!document.querySelector('#launchMatch').disabled");
  await b.assert(
    "document.querySelector('#peer').contentDocument.querySelector('#launchMatch').disabled",
    'Guest waits for host selection',
  );
  await b.js('document.querySelector(\'[data-leader="1"]\').click()');
  await b.wait(
    "document.querySelector('[data-seat=\"1\"] .leader-crown') && !document.querySelector('#peer').contentDocument.querySelector('#launchMatch').disabled",
  );
  await b.assert(
    "document.querySelector('#launchMatch').disabled && document.querySelectorAll('[data-leader]').length===0",
    'Crown transfer revokes the old leader’s controls',
  );
  await b.js(
    "document.querySelector('#peer').contentDocument.querySelector('[data-leader=\"0\"]').click()",
  );
  await b.wait(
    "!document.querySelector('#launchMatch').disabled && document.querySelector('[data-seat=\"0\"] .leader-crown')",
  );
  await b.js(
    "(async()=>{const {RemoteArena}=await import('/network.mjs');const tick=RemoteArena.prototype.tick;RemoteArena.prototype.tick=function(...args){tick.apply(this,args);window.lanState=this;};await document.querySelector('#peer').contentWindow.eval(`(async()=>{const {RemoteArena}=await import('/network.mjs');const tick=RemoteArena.prototype.tick;RemoteArena.prototype.tick=function(...args){tick.apply(this,args);window.lanState=this;};})()`);})()",
  );
  await b.click('[data-arena="3"]');
  await b.wait(`guestDoc.querySelector('[data-arena="3"]').getAttribute('aria-selected')==='true'`);
  await b.click('[data-layout="1"]');
  await b.wait(`guestDoc.querySelector('[data-layout="1"]').getAttribute('aria-checked')==='true'`);
  console.log('PASS Guest sees the selected Lab map and small layout before launch');
  // Restore the large layout for the spawn-coordinate checks below.
  await b.click('[data-layout="0"]');
  await b.wait("!document.querySelector('#launchMatch').disabled");
  await b.click('#launchMatch');
  await b.wait(
    "window.lanState?.time>.1 && document.querySelector('#peer').contentWindow.lanState?.time>.1",
  );
  await b.assert(
    "window.lanState.arena==='lab' && document.querySelector('#peer').contentWindow.lanState.arena==='lab' && window.lanState.players.filter(p=>p.active).length===2",
    'Two LAN browsers enter the same human-only Lab match',
  );
  await b.assert(
    "document.querySelector('#players').textContent.includes('Host 2') && document.querySelector('#peer').contentDocument.querySelector('#players').textContent.includes('Host')",
    'A second player with the same name joins as "Host 2" and both browsers show it',
  );
  await b.js(
    "document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:'a',code:'KeyA'}))",
  );
  await b.delay(150);
  await b.js(
    "document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keyup',{key:'a',code:'KeyA'}))",
  );
  await b.wait('window.lanState.players[1].x<12');
  await b.assert('window.lanState.players[0].x===2', 'Guest movement controls its own C++ player');
  await b.js(
    "document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space'}));document.querySelector('#peer').contentWindow.dispatchEvent(new KeyboardEvent('keyup',{key:' ',code:'Space'}))",
  );
  await b.wait('window.lanState.bombs.some(b=>b.owner===1)');
  await b.js("document.querySelector('#pause').click()");
  await b.wait("!document.querySelector('#pauseMenu').hidden");
  await b.delay(250); // A snapshot sent just before the pause may still arrive.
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
  // Replace the Android socket bridge only; run the actual lobby, WASM host
  // and polling guest in the browser, including privacy transitions.
  await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
    const calls=new Map();let serial=0,handler;
    const interval=window.setInterval.bind(window);
    window.setInterval=(fn,ms,...args)=>interval(()=>{if(!window.suspendRoomTimer || ms!==1000/30)fn(...args)},ms);
    const plugin={
      async start(){window.listening=true;window.hostPort=(window.hostPort||5553)+1;window.ad={name:"Phone's lobby",players:1,mode:'ffa',open:true};return {url:'http://192.168.1.2:'+window.hostPort}},
      async stop(){window.listening=false},
      async advertise(ad){window.ad=ad},
      async stopDiscovery(){},
      async selectCode({ip,port}){if(ip!==3232235778 || port!==5555)throw Error("Wrong code endpoint");return {url:"http://192.168.1.2:5555"};},
      async discover(){return {servers:!parent.listening || !parent.ad.open || parent.hideDiscovery?[]:[{...parent.ad,url:'http://192.168.1.2:'+parent.hostPort,version:(await (await parent.fetch('/build.json')).json()).version}]}},
      async roomRequest({endpoint,path,token,data}){
        if(path==='peer' && parent.blockDirect) throw Error('Direct channel unavailable');
        if(path==='state'){
          parent.polls=(parent.polls||0)+1;
          await new Promise(r=>setTimeout(r,100));
        }
        if(parent.cutWifi) throw Error('Wi-Fi offline');
        if(!parent.listening || endpoint!=='http://192.168.1.2:'+parent.hostPort)throw Error('Wrong native peer');
        const response=await parent.fetch('/api/'+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)});
        const packet = await response.json();
        if(path==='state'){
          if(parent.dropNextPoll){parent.dropNextPoll=false;throw Error('Temporary Wi-Fi interruption')}
          if(packet.frame && packet.room) parent.fullBytes=JSON.stringify(packet).length;
          if(packet.base) parent.deltaBytes=JSON.stringify(packet).length;
        }
        return packet;
      },
      async addListener(name,fn){handler=fn;return {remove(){handler=null}}},
      async reply({id,status,body}){calls.get(id)(new Response(JSON.stringify(body),{status}));calls.delete(id)}
    };
    window.Capacitor={isNativePlatform:()=>true,Plugins:{NearbyLobby:plugin}};
    const network=window.fetch;
    window.fetch=(url,options)=>url==='/api/version'?network('/build.json'):typeof url==='string' && url.startsWith('/api/')
      ? new Promise(resolve=>{const id=++serial;calls.set(id,resolve);handler({id,path:url.slice(5),token:(options.headers.Authorization||'').slice(7),data:JSON.parse(options.body)})})
      : network(url,options);
  `,
  });
  await b.send('Page.navigate', { url: process.env.BLAST_STATIC_URL || 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Phone');
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait("window.listening && !document.querySelector('#lobbyPanel').hidden");
  await b.js(
    "window.phone=document.createElement('iframe');phone.src='/';document.body.append(phone);",
  );
  await b.wait("phone.contentDocument.body?.dataset.ready==='true'");
  await b.js(
    "phone.contentDocument.querySelector('#playMenu').click();phone.contentDocument.querySelector('#connectPlay').click()",
  );
  await b.wait("phone.contentDocument.querySelector('#serverList button')");
  await b.assert(
    "phone.contentDocument.querySelector('#connectAddressForm').hidden",
    'Android discovery requires no address entry',
  );
  await b.click('#lobbyBadge');
  await b.wait(
    "!window.listening && (document.querySelector('#lobbyBadge').getAttribute('aria-checked')==='false')",
  );
  await b.wait("!phone.contentDocument.querySelector('#serverList button')");
  await b.click('#botPlus');
  await b.click('#lobbyBadge');
  await b.wait("window.listening && document.querySelector('#botCount').textContent==='1'");
  await b.wait(
    "phone.contentDocument.querySelector('#serverList button small')?.textContent.includes('2 / 4')",
  );
  await b.js("phone.contentDocument.querySelector('#serverList button').click()");
  await b.wait("document.querySelector('#lobbyCount').textContent==='3 / 4 players'");
  await b.js("phone.contentDocument.querySelector('#flowBack').click()");
  await b.wait("document.querySelector('#lobbyCount').textContent==='2 / 4 players'");
  await b.js("phone.contentDocument.querySelector('#connectPlay').click()");
  await b.wait("phone.contentDocument.querySelector('#serverList button')");
  await b.click('#showRoomCode');
  await b.wait(
    "document.querySelector('#codeDialog').open && document.querySelector('#codeValue').textContent.length===13",
  );
  await b.key('Escape', 'Escape');
  await b.assert(
    "!document.querySelector('#codeDialog').open && !document.querySelector('#lobbyPanel').hidden && window.listening",
    'Back dismisses the room code without closing the host lobby',
  );
  await b.js(
    "window.hideDiscovery=true;phone.contentDocument.querySelector('#refreshServers').click()",
  );
  await b.wait(
    "!phone.contentDocument.querySelector('#serverList button') && !phone.contentDocument.querySelector('#refreshServers').disabled",
  );
  await b.js(
    "phone.contentDocument.querySelector('#codeEntry').open=true;phone.contentDocument.querySelector('#roomCodeInput').value='invalid';phone.contentDocument.querySelector('#codeForm').requestSubmit()",
  );
  await b.wait(
    "phone.contentDocument.querySelector('#codeError').textContent.includes('Check the room code')",
  );
  await b.assert(
    "document.querySelector('#lobbyCount').textContent==='2 / 4 players'",
    'Invalid room code does not allocate a seat',
  );
  await b.js(
    "phone.contentDocument.querySelector('#roomCodeInput').value=document.querySelector('#codeValue').textContent;phone.contentDocument.querySelector('#codeForm').requestSubmit()",
  );

  await b.wait("!phone.contentDocument.querySelector('#lobbyPanel').hidden");
  await b.assert(
    'phone.contentWindow.location.origin===location.origin',
    'Guest joins by room code with no discovery results, without leaving its installed UI',
  );
  await b.js(
    'phone.contentWindow.eval("import(\'/network.mjs\').then(({RemoteArena})=>{const tick=RemoteArena.prototype.tick;RemoteArena.prototype.tick=function(...args){tick.apply(this,args);parent.guestRoom={state:this};parent.guest=this.client;};})")',
  );
  await b.wait("document.querySelector('#lobbyCount').textContent==='3 / 4 players'");
  await b.assert(
    "document.querySelector('#lobbyBadge').disabled",
    'Android host cannot remove a connected guest by switching to bots only',
  );
  await b.assert(
    `(async()=>{const res=await fetch('/api/join',{method:'POST',headers:{},body:JSON.stringify({nickname:'Old',version:'1.0.10'})});return !res.ok && (await res.json()).error.includes('newer version')})()`,
    'Phone host rejects an outdated client before allocating a seat',
  );
  await b.click('[data-mode="teams"]');
  await b.wait('phone.contentDocument.querySelector(\'[data-chair="0"]\')');
  await b.js('phone.contentDocument.querySelector(\'[data-chair="0"]\').click()');
  await b.wait("document.querySelector('[data-swap=accept]')");
  await b.click('[data-swap=accept]');
  await b.wait(
    'document.querySelector(\'.team-line[data-side="1"] [data-seat="0"] .leader-crown\')',
  );
  await b.assert(
    "phone.contentDocument.querySelector('#launchMatch').disabled",
    'Consensual team swap preserves host role and guest identity',
  );
  await b.click('[data-mode="ffa"]');
  await b.click('[data-arena="5"]');
  await b.wait(
    `phone.contentDocument.querySelector('[data-arena="5"]').getAttribute('aria-selected')==='true'`,
  );
  await b.click('[data-layout="1"]');
  await b.wait(
    `phone.contentDocument.querySelector('[data-layout="1"]').getAttribute('aria-checked')==='true'`,
  );
  await b.click('[data-layout="0"]');
  await b.wait("!document.querySelector('#launchMatch').disabled");
  await b.click('#launchMatch');
  await b.wait('window.guestRoom?.state?.time>.1');
  await b.wait(
    "window.guestRoom.state.time>.8 && document.querySelector('#countdown').hidden && phone.contentDocument.querySelector('#countdown').hidden",
  );
  await b.wait('guest.streaming && guest.direct.channel.readyState==="open"');
  await b.js(`window.pushCount=0;window.pushStart=performance.now();window.startPolls=window.polls;
    guest.direct.channel.addEventListener('message',e=>{if(JSON.parse(e.data).frame) window.pushCount++})`);
  await b.delay(2000);
  const sample = await b.js(
    '({hz:pushCount*1000/(performance.now()-pushStart),polls:polls-startPolls})',
  );
  if (sample.hz < 14 || sample.polls > 1)
    throw Error('State stream stalled: ' + JSON.stringify(sample));
  console.log('Pushed state updates/sec with 100 ms RPC delay:', sample);
  // Deliver a stop before an older move. The late request must not restart the player.
  await b.js(`(async()=>{
    const seq=guest.inputSeq+100, p=guestRoom.state.players[guest.seat];
    window.spawnX=p.x;window.walkKey=p.x>6?'ArrowLeft':'ArrowRight';
    await guest.request('input',{x:0,y:0,seq:seq+1});
    await guest.request('input',{x:-1,y:0,seq});
    await new Promise(r=>setTimeout(r,220));
    if(guestRoom.state.players[guest.seat].x!==spawnX) throw Error('Late movement overrode stop');
    guest.inputSeq=seq+1;
  })()`);
  await b.js(
    "phone.contentWindow.dispatchEvent(new KeyboardEvent('keydown',{key:window.walkKey}))",
  );
  await b.wait('Math.abs(guestRoom.state.players[guest.seat].x-spawnX)>.1');
  await b.js("phone.contentWindow.dispatchEvent(new KeyboardEvent('keyup',{key:window.walkKey}))");
  await b.wait(
    "document.querySelector('.player[data-id=\"'+guest.seat+'\"] .player-link')?.textContent.includes('ms')",
  );
  await b.js(`window.suspendRoomTimer=true;window.hiddenAt=guestRoom.state.time;
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
    window.nativeClock=phone.contentWindow.setInterval(()=>window.dispatchEvent(new Event('lan-host-clock')),32)`);
  await b.wait(
    "guestRoom.state.time>hiddenAt+.2 && phone.contentDocument.querySelector('#players').textContent.includes('Host away')",
  );
  await b.js(
    "phone.contentWindow.clearInterval(nativeClock);delete document.hidden;window.suspendRoomTimer=false;document.dispatchEvent(new Event('visibilitychange'))",
  );
  await b.assert(
    '!!phone.contentDocument.querySelector(".player-link .signal-bars")',
    'Measured game link displays quality bars',
  );
  await b.js('guest.input(0,0,true,guestRoom.state.round)');
  await b.wait('guestRoom.state.bombs.some(b=>b.owner===guest.seat)');
  await b.js('window.blockDirect=true;guest.direct.close();window.dropNextPoll=true');
  await b.wait('!window.dropNextPoll && !guest.streaming');
  await b.js('window.startPolls=polls;window.pollStart=performance.now()');
  await b.delay(2000);
  console.log(
    'Fallback requests/sec with same 100 ms delay:',
    await b.js('(polls-startPolls)*1000/(performance.now()-pollStart)'),
  );
  await b.assert(
    'deltaBytes < fullBytes/2',
    'Polling fallback resynchronizes and resumes compact deltas',
  );
  await b.assert(
    'guestRoom.state.players.filter(p=>p.active).length===3',
    'Phone host and polling guest share a C++ match with the retained bot',
  );
  await b.click('#pause');
  await b.wait("!phone.contentDocument.querySelector('#pauseMenu').hidden");
  await b.js('window.cutWifi=true');
  await b.wait("phone.contentDocument.querySelector('#players').textContent.includes('No link')");
  await b.wait("document.querySelector('#players').textContent.includes('Disconnected')");
  await b.js('window.cutWifi=false');
  await b.wait(
    "!phone.contentDocument.querySelector('#players').textContent.includes('No link') && !document.querySelector('#players').textContent.includes('Disconnected')",
  );
  await b.wait("phone.contentDocument.querySelector('#players').textContent.includes('ms')");
  await b.assert(
    "phone.contentDocument.querySelector('#players').textContent.includes('ms')",
    'Guest resumes its seat and measured RTT after a Wi-Fi outage',
  );
  await b.send('Emulation.setDeviceMetricsOverride', {
    width: 740,
    height: 360,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await b.js(`phone.style.cssText='position:fixed;inset:0;width:100vw;height:100dvh;border:0;pointer-events:none';
    window.bothResults=[document,phone.contentDocument];
    window.visibleOnCard=(doc,id)=>{
      const el=doc.querySelector(id), r=el.getBoundingClientRect(), card=doc.querySelector('.flow-card').getBoundingClientRect();
      return el.checkVisibility() && r.width>0 && r.height>0 &&
        r.top>=Math.max(0,card.top) && r.bottom<=Math.min(doc.defaultView.innerHeight,card.bottom) &&
        r.left>=0 && r.right<=doc.defaultView.innerWidth;
    };
    window.seconds=doc=>Number(doc.querySelector('#rematchClock').textContent.match(/(\\d+)s/)?.[1]);`);
  // End the engine match on demand; room protocol, two UIs and votes remain real.
  await b.js(`(async()=>{
    const {PhoneHost}=await import('/phone-host.mjs');
    const sync=PhoneHost.prototype.sync;
    PhoneHost.prototype.sync=function(){
      if(window.finishMatch) this.arena.result={winner:0,matchWinner:0,matchOver:true};
      sync.call(this);
    };
    window.finishMatch=true;
    document.querySelector('#resume').click();
  })()`);
  await b.wait(
    "!document.querySelector('#overlay').hidden && !phone.contentDocument.querySelector('#rematch').hidden",
  );
  await b.wait(
    "bothResults.every(d=>['#rematchClock','#rematchStatus','#rematch','#mainMenu'].every(id=>visibleOnCard(d,id)) && seconds(d)>0)",
  );
  await b.js(
    "window.initialTimes=bothResults.map(seconds);document.querySelector('#rematch').click()",
  );
  await b.wait(
    "document.querySelector('#rematch').disabled && phone.contentDocument.querySelector('#rematchStatus').textContent==='Phone wants a rematch' && phone.contentDocument.querySelector('#rematch').textContent==='Accept rematch'",
  );
  await b.wait(
    "bothResults.every((d,i)=>seconds(d)<initialTimes[i] && visibleOnCard(d,'#rematchClock') && visibleOnCard(d,'#rematchStatus'))",
  );
  await b.assert(
    'Math.abs(seconds(document)-seconds(phone.contentDocument))<=1',
    'Both landscape players see the offer and the same ticking vote window',
  );
  await b.js("window.finishMatch=false;phone.contentDocument.querySelector('#rematch').click()");
  await b.wait(
    "!document.querySelector('#lobbyPanel').hidden && !phone.contentDocument.querySelector('#lobbyPanel').hidden",
  );
  await b.assert(
    "document.querySelector('#lobbyCount').textContent==='3 / 4 players'",
    'Unanimous human rematch returns both players and bot to their shared lobby',
  );
  await b.js("window.finishMatch=true;document.querySelector('#launchMatch').click()");
  await b.wait(
    "!document.querySelector('#rematch').hidden && !phone.contentDocument.querySelector('#mainMenu').hidden",
  );
  await b.js("phone.contentDocument.querySelector('#rematch').click()");
  await b.wait(
    "document.querySelector('#rematchStatus').textContent==='Phone 2 wants a rematch' && visibleOnCard(document,'#rematchStatus') && document.querySelector('#rematch').textContent==='Accept rematch'",
  );
  await b.js("phone.contentDocument.querySelector('#mainMenu').click()");
  await b.wait(
    "document.body.dataset.menuPage==='home' && phone.contentDocument.body.dataset.menuPage==='home' && !window.listening",
  );
  await b.click('#playMenu');
  await b.click('#createLobby');
  await b.wait('window.listening');
  await b.click('#botPlus');
  await b.click('#launchMatch');
  await b.wait("!window.listening && document.querySelector('#overlay').hidden");
  await b.assert(
    "!document.querySelector('.player-link')",
    'Starting against bots closes the LAN listener and runs offline',
  );
  await b.js(
    "document.querySelector('#confirmLeave').click();document.querySelector('#playMenu').click()",
  );
  await b.click('#offlinePlay');
  await b.wait(
    "!document.querySelector('#lobbyPanel').hidden && Number(document.querySelector('#botCount').textContent)>0",
  );
  await b.assert(
    "!window.listening && !document.querySelector('#launchMatch').disabled",
    'Offline play creates a ready bot lobby without advertising a LAN server',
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
