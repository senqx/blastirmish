// Test the actual scroll boxes and navigation hit targets, including text overflow.
import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/menu-layout');
try {
  await b.send('Page.enable');
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  await b.send('Runtime.enable');
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18800' });
  await b.wait("document.body?.dataset.ready==='true'");
  await b.signIn('Layout');
  const tap = id => b.js('document.getElementById(' + JSON.stringify(id) + ').click()');
  for (const [width, height] of [
    [844, 390],
    [740, 360],
    [667, 375],
  ]) {
    await b.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: true,
    });
    for (const [route, back] of [
      [['menuSettings'], 1],
      [['openTutorial'], 1],
      [['playMenu'], 1],
      [['playMenu', 'sandboxPlay'], 2],
      [['playMenu', 'createLobby'], 2],
    ]) {
      for (const id of route) await tap(id);
      await b.delay(150);
      const info = await b.js(
        "(()=>{const p=document.querySelector('.flow-card'),r=document.querySelector('#flowBack').getBoundingClientRect();return {page:document.body.dataset.menuPage,overflow:p.scrollHeight-p.clientHeight,back:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id,keyboard:[...p.querySelectorAll('.keys-only')].some(e=>e.getClientRects().length>0)}})()",
      );
      console.log(width, height, info);
      if (info.overflow > 2)
        console.log(
          await b.js(
            "[...document.querySelectorAll('.flow-card > *, #menuSettingsPanel > *')].filter(e=>e.offsetHeight).map(e=>[e.id||e.className,e.offsetHeight,e.offsetWidth])",
          ),
        );
      if (info.overflow > 2 || info.back !== 'flowBack' || info.keyboard)
        throw Error('Menu does not fit or Back is obstructed.');
      if (info.page === 'play') {
        await b.js('document.fonts.ready.then(()=>true)');
        await b.assert(
          `[...document.querySelectorAll('.play-modes h2')].every(h=>{
          const style=getComputedStyle(h),range=document.createRange();
          range.selectNodeContents(h);
          const text=range.getBoundingClientRect(), card=h.parentElement.getBoundingClientRect();
          return [...document.fonts].some(f=>f.family.includes('Montserrat') && f.status==='loaded') &&
            (style.letterSpacing==='normal' || parseFloat(style.letterSpacing)>=0) && text.left>=card.left && text.right<=card.right &&
            text.bottom<=h.nextElementSibling.getBoundingClientRect().top;
        })`,
          'Both mode headings fit their cards with the bundled font',
        );
        if (width === 740) await b.screenshot('play-headings.png');
      }
      if (info.page === 'lobby') {
        await b.js(
          "document.querySelector('[data-mode=teams]').click();document.querySelector('[data-chair=\"1\"]').click()",
        );
        await b.assert(
          '!!document.querySelector(\'.team-line[data-side="1"] [data-seat="0"]\')',
          'Taking an empty seat changes your team',
        );
        await b.js("for(let i=0;i<3;i++)document.querySelector('#botPlus').click()");
        await b.assert(
          "(()=>{const last=document.querySelector('.lobby-lineup .choice-buttons').getBoundingClientRect(),card=document.querySelector('.flow-card').getBoundingClientRect();return last.bottom<=card.bottom})()",
          '2v2 controls stay inside the phone lobby',
        );
      }
      for (let i = 0; i < back; i++) await tap('flowBack');
    }
  }
  await tap('menuSettings');
  await b.js("document.querySelector('.flow-card').style.maxHeight='160px'");
  await b.wait("document.querySelector('.scroll-cue:not([hidden])')");
  await b.js("document.querySelector('.flow-card').scrollTop=1000");
  await b.assert(
    "(()=>{const r=document.querySelector('#flowBack').getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id==='flowBack'})()",
    'Back remains reachable while scrolling a short window',
  );
} finally {
  b.close();
}
