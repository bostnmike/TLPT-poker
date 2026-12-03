/* Shared page-level narration and separate, written-only help dialogs. */
(() => {
  // Square viewports into the approved 1983 × 793 cast artwork. Reuse one
  // cached image for the original cast; keep it independent of homepage edits.
  // Hockey uses its separately approved 512px transparent headshot.
  const portrait = 'images/site/norm-many-faces.jpg';
  const redChip = 'images/site/chip-T-25000.png';
  const greenChip = 'images/site/chip-T-25.png';
  const portraits = {
    referee: [390, 90, 240],
    weather: [662, 82, 250],
    clock: [1088, 78, 250],
    explorer: [1380, 80, 290],
    detective: [90, 285, 280],
    hotline: [570, 330, 250],
    classic: [860, 315, 250],
    host: [1173, 342, 270],
    hockey: [40, 30, 400]
  };
  const add = (parent, tag, text, className) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    parent.append(el);
    return el;
  };
  function headshot(parent) {
    const frame = add(parent, 'span', '', 'norm-headshot');
    frame.setAttribute('aria-hidden', 'true');
    const img = add(frame, 'img');
    img.alt = '';
    img.width = 1983;
    img.height = 793;
    img.decoding = 'async';
    return key => {
      const character = Object.hasOwn(portraits, key) ? key : 'classic';
      const [x, y, size] = portraits[character];
      const hockey = character === 'hockey';
      const sourceWidth = hockey ? 512 : 1983;
      const source = hockey ? 'images/site/norm-hockey-headshot.webp' : portrait;
      if (img.getAttribute('src') !== source) img.src = source;
      img.width = sourceWidth;
      img.height = hockey ? 512 : 793;
      frame.dataset.normCharacter = character;
      img.style.width = (sourceWidth / size * 100) + '%';
      img.style.left = (-x / size * 100) + '%';
      img.style.top = (-y / size * 100) + '%';
    };
  }
  function mount(opener, currentView) {
    const section = document.createElement('section');
    section.className = 'norm-page-guide';
    section.id = 'norm-narrates-panel';
    section.hidden = true;
    const anchor = opener.closest('.control-deck-heading, .dashboard-summary-row') || opener;
    anchor.after(section);
    const toolbar = document.createElement('div');
    toolbar.className = 'norm-narration-toolbar';
    if (anchor === opener) opener.before(toolbar);
    else anchor.append(toolbar);
    const toggle = add(toolbar, 'button', '', 'norm-narration-switch');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-label', 'Norm Narrates');
    toggle.setAttribute('aria-controls', section.id);
    add(toggle, 'span', 'Norm Narrates');
    const track = add(toggle, 'span', '', 'norm-switch-track');
    const chip = add(track, 'img', '', 'norm-switch-chip');
    chip.alt = '';
    chip.width = chip.height = 24;
    chip.decoding = 'async';
    const switchState = add(toggle, 'span', '', 'norm-switch-state');
    switchState.setAttribute('aria-hidden', 'true');
    const syncPortrait = headshot(section);
    const intro = add(section, 'div', '', 'norm-page-intro');
    add(intro, 'h3', 'Norm Narrates');
    const description = add(intro, 'p');
    const controls = add(section, 'div', '', 'norm-page-controls');
    const audio = add(controls, 'audio', '', 'norm-page-audio');
    audio.controls = true;
    audio.preload = 'none';
    const status = add(section, 'p', '', 'norm-narration-status');
    status.hidden = true;
    status.setAttribute('role', 'status');
    opener.textContent = 'Read-me guide\u00a0↗';
    opener.title = 'If Norm’s not enough, open the written guide.';
    opener.classList.add('norm-read-guide');
    toolbar.append(opener);
    opener.addEventListener('click', () => audio.pause());
    audio.addEventListener('error', () => {
      if (!audio.getAttribute('src')) return;
      status.textContent = 'Norm’s microphone is taking a break. The written guide is still available through the Read-me guide link.';
      status.hidden = false;
    });
    const sync = () => {
      const view = currentView();
      if (!section.hidden) syncPortrait(view.portrait);
      section.setAttribute('aria-label', 'Norm Narrates: ' + view.title);
      description.textContent = view.description ?? (view.audio ? 'Norm’s take on ' + view.title + '.' : 'The recording is on the way. Open the Read-me guide.');
      audio.setAttribute('aria-label', 'Listen to Norm explain ' + view.title);
      opener.setAttribute('aria-label', 'Read-me guide: ' + view.title);
      audio.hidden = !view.audio;
      if ((audio.getAttribute('src') || '') === (view.audio || '')) return;
      if (audio.hasAttribute('src')) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        status.hidden = true;
      }
      if (!section.hidden && view.audio) audio.src = view.audio;
    };
    const setOpen = open => {
      section.hidden = !open;
      toggle.setAttribute('aria-checked', String(open));
      switchState.textContent = open ? 'On' : 'Off';
      chip.src = open ? greenChip : redChip;
      if (open) sync();
      else audio.pause();
    };
    setOpen(false);
    sync();
    toggle.addEventListener('click', () => setOpen(section.hidden));
    window.addEventListener('pagehide', () => setOpen(false));
    return sync;
  }
  window.TLPTGuide = { mount };
  const opener = document.querySelector('[data-stats-help-open]');
  if (!opener) return;
  const key = opener.dataset.statsHelpOpen;
  const currentView = () => window.TLPTStatsGuides[key === 'knockouts' && document.querySelector('[data-knockouts-view="bounties"]')?.getAttribute('aria-pressed') === 'true' ? 'bounties' : key];
  const sync = mount(opener, currentView);
  const viewObserver = new MutationObserver(sync);
  document.querySelectorAll('[data-knockouts-view]').forEach(button => {
    viewObserver.observe(button, {attributes:true, attributeFilter:['aria-pressed']});
  });
  const dialog = document.getElementById('stats-help');
  const title = document.getElementById('stats-help-title');
  const close = dialog.querySelector('[data-stats-help-close]');
  const content = dialog.querySelector('.stats-help-content');
  let priorOverflow = '';
  opener.addEventListener('click', () => {
    const view = currentView();
    title.textContent = view.title + ' · How to use this view';
    content.replaceChildren();
    add(content, 'p', view.intro);
    for (const [heading, body] of view.sections) {
      add(content, 'h3', heading);
      add(content, 'p', body);
    }
    if (view.scope) {
      add(content, 'h3', 'What the event filters do');
      add(content, 'p', 'Event format selects single-table / Sit & Go, multi-table, or both. Bounties selects events with or without bounties—not whether a particular player opted in. Everyone at a matching event is included. Filters start at All / All. Reset to All clears those event filters, not your other page choices. Career ratings, cards and awards never change.');
    }
    priorOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    document.body.style.overflow = priorOverflow;
    opener.focus();
  });
})();
