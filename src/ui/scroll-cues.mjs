// Touch WebViews hide their scrollbar at rest. Keep a small position indicator
// on overflowing sheets, outside the controls; hide it as soon as the sheet fits.
export function installScrollCues() {
  for (const panel of document.querySelectorAll('.menu-card, #sandboxBody')) {
    const rail = document.createElement('span'),
      thumb = document.createElement('i');
    rail.className = 'scroll-cue';
    rail.setAttribute('aria-hidden', 'true');
    rail.hidden = true;
    rail.append(thumb);
    document.body.append(rail);
    let frame = 0;
    function update() {
      frame = 0;
      const height = panel.clientHeight,
        overflow = panel.scrollHeight - height;
      rail.hidden = !height || overflow < 3 || getComputedStyle(panel).overflowY === 'hidden';
      if (rail.hidden) return;
      const rect = panel.getBoundingClientRect(),
        track = height - 32;
      const length = Math.max(18, (track * height) / panel.scrollHeight);
      Object.assign(rail.style, {
        left: rect.right - 12 + 'px',
        top: rect.top + 16 + 'px',
        height: track + 'px',
      });
      thumb.style.height = length + 'px';
      thumb.style.top =
        (track - length) * Math.max(0, Math.min(1, panel.scrollTop / overflow)) + 'px';
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    new ResizeObserver(schedule).observe(panel);
    new MutationObserver(schedule).observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'class'],
    });
    panel.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
  }
}
