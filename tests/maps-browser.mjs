import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/maps');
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
  await b.signIn('Explorer');
  await b.assert(
    "document.querySelectorAll('.arena-preview svg').length===6",
    'Every map has a corresponding vector icon',
  );
  await b.assert(
    "[...document.querySelectorAll('.arena-preview')].every(e=>getComputedStyle(e).backgroundImage==='none')",
    'Map icons have no old gradient artwork behind them',
  );
  await b.js(
    "(async()=>{const bridge=await import('/engine/bridge.mjs');window.Arena=bridge.Arena;window.readState=bridge.readState;})()",
  );
  async function launch(theme) {
    await b.js(
      `(async()=>{document.querySelector('#playMenu').click();document.querySelector('#createLobby').click();while(document.querySelector('#lobbyPanel').hidden)await new Promise(r=>setTimeout(r,10));document.querySelector('#botPlus').click();document.querySelector('[data-arena="${theme}"]').click();document.querySelector('#launchMatch').click();})()`,
    );
    await b.wait(
      `readState().arena==='${theme === 2 ? 'ice' : theme === 3 ? 'lab' : 'jungle'}' && readState().time>.01`,
    );
    // Use the actual C++ engine with two idle humans to exercise late-round states.
    await b.js(`window.fixture=new Arena(0,1,{theme:${theme},activeMask:3,botMask:0,teamMask:-1})`);
  }
  await launch(2);
  await b.js('fixture.tick(4.5)');
  await b.wait('readState().players[0].stillFor>4 && !readState().players[0].frozen');
  await b.screenshot('freezing-warning.png');
  await b.js('fixture.tick(.52)');
  await b.wait('readState().players[0].frozen');
  await b.assert(
    'fixture.place(0)===false && readState().bombs.length===0',
    'Frozen players cannot place bombs through WASM',
  );
  await b.screenshot('frozen-skier.png');
  await b.js('fixture.tick(71)');
  await b.wait(
    "!document.querySelector('#hazardAlert').hidden && document.querySelector('#hazardAlert span').textContent.includes('Avalanche approaching')",
  );
  await b.assert(
    'readState().grid.flat().every(t=>t!=="hazard")',
    'Avalanche direction is announced before snow coverage starts',
  );
  await b.screenshot('avalanche-warning.png');
  await b.js('fixture.tick(10)');
  await b.wait('readState().grid.flat().includes("hazard")');
  await b.screenshot('avalanche-burial.png');
  await b.js("document.querySelector('#confirmLeave').click()");
  await launch(1);
  // Substitute only the rendered positions after a real engine tick. Observe the
  // roof composite in successive frames, including after the local player dies.
  await b.js(`(()=>{
    const tick=Arena.prototype.tick,draw=CanvasRenderingContext2D.prototype.drawImage;
    window.roomPose='outside';window.roofOpacity=[];
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(image.width===320 && image.height===216)window.roofOpacity.push(this.globalAlpha);
      return draw.call(this,image,...args);
    };
    Arena.prototype.tick=function(dt){tick.call(this,dt);const [local,guest]=this.players;
      guest.x=6;guest.y=6;
      if(roomPose!=='outside'){local.x=7;local.y=6;local.alive=roomPose==='inside';}
    };
    window.restoreRoof=()=>{Arena.prototype.tick=tick;CanvasRenderingContext2D.prototype.drawImage=draw;};
  })()`);
  await b.wait(
    'roofOpacity.at(-1)===1',
    'A guest inside does not uncover the roof for an outside player',
  );
  await b.js("roomPose='inside'");
  await b.wait('Math.abs(roofOpacity.at(-1)-.2)<.01', 'The local occupant sees through the roof');
  await b.wait("document.querySelector('#countdown').hidden");
  await b.screenshot('temple-interior.png');
  await b.js("roomPose='spectator'");
  await b.wait('roofOpacity.at(-1)===1', 'A dead observer cannot reveal temple occupants');
  await b.js('restoreRoof()');

  await b.js('fixture.tick(80.1)');
  await b.wait("readState().grid.flat().includes('hazard')");
  await b.assert(
    'readState().gemCell<0 && !readState().warnings.length',
    'Standard Jungle flood has no gem or advance poison markers',
  );
  await b.screenshot('temple-flood.png');
  await b.js("document.querySelector('#confirmLeave').click()");
  await launch(3);
  await b.assert(
    "readState().arena==='lab' && readState().conveyors.length>0",
    'Lab preserves conveyor mechanics',
  );
  await b.screenshot('lab-scientists.png');
  await b.assert(
    'readState().portals.length===2 && readState().conveyors.length===26',
    'Lab exposes full-width belts and paired edge portals',
  );
  await b.assert(
    `(async()=>{const factory=(await import('/engine/skirmish.mjs')).default;const w=await factory();w._game_configure_match(3,0,1,3,0,-1,0);w._game_move(0,0,1);w._game_tick(.33);w._game_move(0,-1,0);w._game_tick(.22);const s=JSON.parse(w.UTF8ToString(w._game_state()));return s.players[0].x>12 && Math.abs(s.players[0].y-4)<.1;})()`,
    'Walking into a Lab border portal transports the player across the arena',
  );
  await b.assert(
    `(async()=>{
      const game=await import('/game.mjs');
      const pixels=()=>game.terrainLayersForTest().map(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data);
      // Complex hole paths can be anti-aliased slightly differently when the
      // whole map is rasterized. Allow faint edge differences and a handful of
      // stronger edge pixels; a missing or stale tile changes hundreds of
      // pixels by a large amount.
      const equal=()=>{const incremental=pixels();game.redrawTerrainForTest();const full=pixels();
        let faint=0,strong=0,first=null;
        for(let k=0;k<full.length;k++)for(let j=0;j<full[k].length;j+=4){
          let d=0;for(let q=0;q<4;q++)d=Math.max(d,Math.abs(incremental[k][j+q]-full[k][j+q]));
          if(d>40){strong++;if(!first)first=[k,(j/4)%game.terrainLayersForTest()[k].width,Math.floor(j/4/game.terrainLayersForTest()[k].width)];}if(d)faint++;
        }
        window.lastTerrainDiff={strong,faint,first};return strong<=8&&faint<400;};
      const results=[0,0,0,0,0,0];
      // Early crate breaks/gates, then each final hazard as it changes terrain.
      for(const [theme,from] of [[0,2],[0,79],[1,2],[1,79.5],[2,2],[2,79],[3,2],[3,79.5],[4,79],[5,79]]){
        window.fixture=new Arena(0,2,{theme,activeMask:15,botMask:14,teamMask:-1});fixture.tick(from);if(from<50)fixture.place(0);
        let compared=0,start=performance.now();game.renderFrame(start);
        for(let i=1;i<400&&compared<3&&!readState().result;i++){
          const before=readState();game.renderFrame(start+i*50);const after=readState();
          const warn=s=>s.warnings.map(([c])=>c).join();
          if(before.terrainRevision===after.terrainRevision&&warn(before)===warn(after))continue;
          if(!equal())throw Error('Terrain mismatch on theme '+theme+' at '+after.time+': '+JSON.stringify(window.lastTerrainDiff));
          compared++;
        }
        results[theme]+=compared;
      }
      if(!results.every(n=>n>0))throw Error('No terrain change sampled per map: '+results);
      return true;
    })()`,
    'Incremental terrain updates match a full redraw on all maps, apart from faint edge smoothing',
  );
  await b.js(
    'window.fixture=new Arena(0,1,{theme:3,activeMask:3,botMask:0,teamMask:-1});fixture.place(0);fixture.tick(.05)',
  );
  await b.wait('readState().bombs.length===1');
  await b.screenshot('lab-chemical-bomb.png');
  await b.assert('readState().bombs[0].owner===0', 'Chemical flask keeps its player owner');
  await b.js(
    'window.fixture=new Arena(0,1,{theme:3,activeMask:3,botMask:0,teamMask:-1});fixture.place(0);fixture.tick(2.6)',
  );
  await b.wait('readState().fire.length>0');
  await b.delay(150);
  await b.screenshot('lab-charged-smoke.png');
  await b.js(
    'window.fixture=new Arena(0,1,{theme:3,activeMask:3,botMask:0,teamMask:-1});fixture.tick(70)',
  );
  await b.screenshot('lab-core-unstable.png');
  await b.js('fixture.tick(11)');
  await b.wait("document.querySelector('#hazardAlert strong').textContent==='CONTAINMENT LOST'");
  await b.screenshot('lab-core-opening.png');
  await b.js('fixture.tick(15)');
  await b.wait("readState().grid[6][7]==='void'");
  await b.delay(200);
  await b.screenshot('lab-orbit-collapse.png');
  await b.assert(
    "readState().grid.flat().filter(t=>t==='void').length>30 && readState().grid.flat().every(t=>t!=='hazard')",
    'Lab collapse reveals space instead of electrical hazard tiles',
  );
  await b.assert(
    `(async()=>{const v=await import('/themes.mjs');const c=document.createElement('canvas').getContext('2d');v.chemicalSmoke(c,0,0,2,1,.4);v.portalBlock(c,45,1);v.electricTrail(c,0,0,.5,15,1);v.orbitTile(c,91,1,'solid',{});return true;})()`,
    'Vector electrical trails and orbiting block visuals render',
  );
  await b.assert(
    `(async()=>{const {portalBlock,chemicalBomb}=await import('/themes.mjs');const make=()=>{const a=document.createElement('canvas');a.width=900;a.height=780;return a.getContext('2d');};const portal=make(),actor=make();portalBlock(portal,45,0);portalBlock(portal,45,0,true);portalBlock(actor,45,0);chemicalBomb(actor,30,211,'#ff0000',2,2.6,1,0);portalBlock(actor,45,0,true);const a=portal.getImageData(30,211,1,1).data,b=actor.getImageData(30,211,1,1).data;return [...a].every((v,i)=>v===b[i]);})()`,
    'Portal front housing covers flasks inside the entrance instead of painting them on top',
  );
  await b.assert(
    `(async()=>{const {labCore}=await import('/themes.mjs');const a=document.createElement('canvas');a.width=900;a.height=780;const c=a.getContext('2d');labCore(c,{time:50},0);return c.getImageData(450,408,1,1).data[1]>210&&c.getImageData(450,356,1,1).data[1]>190&&c.getImageData(450,356,1,1).data[1]<230;})()`,
    'Stable core shows the complete orbit with a dimmer far half',
  );
  await b.assert(
    `(async()=>{const {labCore}=await import('/themes.mjs');const sample=(t,unstable)=>{const a=document.createElement('canvas');a.width=900;a.height=780;const c=a.getContext('2d');labCore(c,{time:unstable?75:60},t);return [...c.getImageData(424,455,1,1).data].join(',');};return sample(0,true)!==sample(.2,true)&&sample(0,false)===sample(.2,false);})()`,
    'Containment control lights flash during the final ten seconds and remain steady beforehand',
  );
  await b.assert(
    `(async()=>{const {labCore}=await import('/themes.mjs');const canvas=document.createElement('canvas');canvas.width=900;canvas.height=780;const c=canvas.getContext('2d');labCore(c,{time:100},0);return c.getImageData(450,403,1,1).data[2]>100 && c.getImageData(450,390,1,1).data[2]<30;})()`,
    'Black-hole near rings remain visible in front of the dark center',
  );
  await b.assert(
    `(async()=>{const {paintScene}=await import('/depth.mjs');const v=await import('/visuals.mjs');const {themedBlock}=await import('/themes.mjs');for(const theme of ['volcano','ice','jungle','lab','classic','desert'])for(const fragile of [false,true]){const make=()=>{const a=document.createElement('canvas');a.width=140;a.height=220;return a.getContext('2d');};const north=make(),south=make(),scene=make();const block=(c,y)=>{if(!themedBlock(c,40,y,theme,fragile,1))(fragile?v.mineCrate:v.mineBlock)(c,40,y,1);};block(north,40);block(south,90);paintScene([{depth:120,paint:()=>block(scene,90)},{depth:70,paint:()=>block(scene,40)}]);const n=north.getImageData(0,0,140,220).data,q=south.getImageData(0,0,140,220).data,r=scene.getImageData(0,0,140,220).data;let overlap=0;for(let i=0;i<n.length;i+=4)if(n[i+3]===255&&q[i+3]===255){overlap++;for(let k=0;k<4;k++)if(r[i+k]!==q[i+k])return false;}if(!overlap)return false;}return true;})()`,
    'Southern solid and fragile sprites cover northern sprites on every map',
  );
  await b.js(
    "document.querySelector('#confirmLeave').click();document.querySelector('#playMenu').click();document.querySelector('#createLobby').click()",
  );
  await b.wait("!document.querySelector('#lobbyPanel').hidden");
  await b.screenshot('detailed-arena-icons.png');
  if (b.errors.length) throw new Error(b.errors.join('\n'));
  console.log('Map mechanic browser checks passed');
} finally {
  b.close();
}
