/* Activities extras (his ask 2026-12-16): map pin tooltips (hover/focus/click,
   plus row-hover sync), photo-chip hover thumbnail popover, and the lightbox.
   Everything degrades to a no-op when a page has no map or no photos. */
document.addEventListener('DOMContentLoaded', () => {
  /* ---------- activities map ---------- */
  const map = document.getElementById('activities-map');
  if (map) {
    const pins = Array.from(map.querySelectorAll('.map-pin'));

    // tooltip stays centered on the pin whenever it fits inside the map card;
    // only flips inward (.tip-left / .tip-right) when centering would overflow
    const positionTip = (pin) => {
      const tip = pin.querySelector('.map-pin-tip');
      if (!tip) return;
      const mapRect = map.getBoundingClientRect();
      const pinRect = pin.getBoundingClientRect();
      const center = pinRect.left + pinRect.width / 2 - mapRect.left;
      const half = tip.offsetWidth / 2;
      const margin = 8;
      pin.classList.remove('tip-left', 'tip-right');
      if (center - half < margin) pin.classList.add('tip-right');
      else if (center + half > mapRect.width - margin) pin.classList.add('tip-left');
    };

    const closeAll = () => pins.forEach((p) => p.classList.remove('open'));
    // only one tooltip at a time: strip open/hover/single from every pin except keep
    const sole = (keep) => {
      pins.forEach((p) => {
        if (p === keep) return;
        p.classList.remove('open', 'hover', 'single');
        p.querySelectorAll('.map-tip-line').forEach((line) => line.classList.remove('active'));
      });
    };

    pins.forEach((pin) => {
      pin.addEventListener('focusin', () => {
        sole(pin);
        positionTip(pin);
      });
    });

    // when pin hit boxes overlap (Hangzhou / Daejeon are ~5px apart on screen)
    // the pin nearest to the pointer wins, instead of whichever sits later in
    // the DOM; .hover is JS-managed so the native :hover can't light the wrong one
    const pinAt = (x, y) => {
      let best = null;
      let bestD = Infinity;
      pins.forEach((p) => {
        const r = p.getBoundingClientRect();
        const dx = x - (r.left + r.width / 2);
        const dy = y - (r.top + r.height / 2);
        if (Math.abs(dx) <= r.width / 2 && Math.abs(dy) <= r.height / 2) {
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = p; }
        }
      });
      return best;
    };
    let nearPin = null;
    let rowLeaveTimer = 0;
    map.addEventListener('pointermove', (e) => {
      const tip = e.target.closest ? e.target.closest('.map-pin-tip') : null;
      const pin = tip ? tip.closest('.map-pin') : pinAt(e.clientX, e.clientY);
      if (pin === nearPin) return;
      if (nearPin) nearPin.classList.remove('hover');
      nearPin = pin;
      if (nearPin) {
        clearTimeout(rowLeaveTimer);
        sole(nearPin); // hovering another pin replaces any open/hovered one
        // a direct pin hover always shows every visit at that city
        nearPin.classList.remove('single');
        nearPin.querySelectorAll('.map-tip-line').forEach((line) => line.classList.remove('active'));
        positionTip(nearPin);
        nearPin.classList.add('hover');
      }
    });
    map.addEventListener('pointerleave', () => {
      if (nearPin) { nearPin.classList.remove('hover'); nearPin = null; }
    });

    map.addEventListener('click', (e) => {
      const direct = e.target.closest ? e.target.closest('.map-pin') : null;
      if (!direct) return;
      e.stopPropagation();
      const pin = (e.clientX || e.clientY) ? (pinAt(e.clientX, e.clientY) || direct) : direct;
      positionTip(pin);
      const wasOpen = pin.classList.contains('open');
      closeAll();
      if (!wasOpen) pin.classList.add('open');
    });

    // hovering an activity list row lights up the matching pin + its tooltip
    // with only that row's meeting (direct pin hover still shows every visit)
    const pinByCoord = {};
    pins.forEach((pin) => { pinByCoord[pin.getAttribute('data-coord')] = pin; });
    document.querySelectorAll('.date-list li[data-latlng]').forEach((row) => {
      const pin = pinByCoord[row.getAttribute('data-latlng')];
      if (!pin) return;
      row.addEventListener('mouseenter', () => {
        clearTimeout(rowLeaveTimer);
        closeAll();
        sole(pin);
        pin.classList.add('hover', 'single');
        const idx = row.getAttribute('data-activity-idx');
        pin.querySelectorAll('.map-tip-line').forEach((line) => {
          line.classList.toggle('active', line.getAttribute('data-activity-idx') === idx);
        });
        positionTip(pin);
      });
      // keep .single while the tooltip fades out (0.15s), otherwise the full
      // list flashes back for a frame during the opacity transition
      row.addEventListener('mouseleave', () => {
        pin.classList.remove('hover');
        clearTimeout(rowLeaveTimer);
        rowLeaveTimer = setTimeout(() => pin.classList.remove('single'), 160);
      });
    });

    document.addEventListener('click', (e) => {
      if (!map.contains(e.target)) closeAll();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      closeAll();
      // Escape also dismisses a keyboard-opened tooltip: drop focus so
      // :focus-visible / :has(:focus-visible) stop matching
      if (map.contains(document.activeElement)) document.activeElement.blur();
    });
  }

  /* ---------- photo lightbox (opened from .photo-chip / .photo-pop-thumb) ---------- */
  let lb = null;
  let lbImg, lbPrev, lbNext;
  let group = [];
  let index = 0;
  let lastFocus = null;
  let suppressPop = false;

  function ensureLightbox() {
    if (lb) return;
    lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Photo viewer');
    lb.innerHTML =
      '<img alt="">' +
      '<button type="button" class="lightbox-btn lightbox-close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button>' +
      '<button type="button" class="lightbox-btn lightbox-prev" aria-label="Previous photo"><i class="fa-solid fa-chevron-left"></i></button>' +
      '<button type="button" class="lightbox-btn lightbox-next" aria-label="Next photo"><i class="fa-solid fa-chevron-right"></i></button>';
    document.body.appendChild(lb);
    lbImg = lb.querySelector('img');
    lbPrev = lb.querySelector('.lightbox-prev');
    lbNext = lb.querySelector('.lightbox-next');

    lb.querySelector('.lightbox-close').addEventListener('click', close);
    lbPrev.addEventListener('click', (e) => { e.stopPropagation(); step(-1); });
    lbNext.addEventListener('click', (e) => { e.stopPropagation(); step(1); });
    lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
  }

  function show() {
    const item = group[index];
    if (!item) return;
    lbImg.src = item.src;
    lbImg.alt = item.caption || 'Activity photo';
    lb.classList.toggle('lightbox-none', group.length < 2);
  }

  function step(delta) {
    if (group.length < 2) return;
    index = (index + delta + group.length) % group.length;
    show();
  }

  function openLightbox(btn, startIndex) {
    ensureLightbox();
    const poster = btn.getAttribute('data-poster');
    if (poster) {
      // publication poster button (his ask 2026-12-17): single image in the same viewer
      group = [{ src: poster, caption: 'Poster' }];
    } else {
      const wrap = btn.closest('.photo-set');
      const data = wrap ? wrap.querySelector('.photo-data') : null;
      const entries = data ? Array.from(data.querySelectorAll('[data-src]')) : [];
      group = entries.map((el) => ({
        src: el.getAttribute('data-src'),
        caption: el.getAttribute('data-caption') || '',
      }));
    }
    if (!group.length) return;
    index = Math.min(Math.max(0, startIndex || 0), group.length - 1);
    lastFocus = btn;
    show();
    lb.classList.add('open');
    lb.querySelector('.lightbox-close').focus();
  }

  function close() {
    if (!lb) return;
    lb.classList.remove('open');
    if (lastFocus && typeof lastFocus.focus === 'function') {
      suppressPop = true;
      lastFocus.focus();
      suppressPop = false;
    }
  }

  /* ---------- hover thumbnail popover for photo chips ---------- */
  let pop = null;
  let popHideTimer = null;
  let popChip = null;

  function ensurePop() {
    if (pop) return;
    pop = document.createElement('div');
    pop.className = 'photo-pop';
    pop.addEventListener('mouseenter', () => clearTimeout(popHideTimer));
    pop.addEventListener('mouseleave', scheduleHidePop);
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('.photo-pop-thumb');
      if (!b || !popChip) return;
      const chip = popChip;
      const idx = Number(b.getAttribute('data-idx')) || 0;
      hidePopNow();
      openLightbox(chip, idx);
    });
    document.body.appendChild(pop);
  }

  function scheduleHidePop() {
    clearTimeout(popHideTimer);
    popHideTimer = setTimeout(hidePopNow, 180);
  }

  function hidePopNow() {
    clearTimeout(popHideTimer);
    if (pop) pop.classList.remove('open');
    popChip = null;
  }

  function showPop(chip) {
    ensurePop();
    clearTimeout(popHideTimer);
    popChip = chip;
    const wrap = chip.closest('.photo-set');
    const data = wrap ? wrap.querySelector('.photo-data') : null;
    const entries = data ? Array.from(data.querySelectorAll('[data-src]')) : [];
    pop.innerHTML = '';
    entries.forEach((el, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'photo-pop-thumb';
      b.setAttribute('data-idx', i);
      b.setAttribute('aria-label', el.getAttribute('data-caption') || ('Photo ' + (i + 1)));
      const im = document.createElement('img');
      im.src = el.getAttribute('data-src');
      im.alt = '';
      b.appendChild(im);
      pop.appendChild(b);
    });
    if (!entries.length) return;
    // fixed-position popover: centered above the chip, clamped to the viewport,
    // flips below when there is no room above
    const r = chip.getBoundingClientRect();
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    let left = r.left + r.width / 2 - pw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    let top = r.top - ph - 8;
    if (top < 8) top = r.bottom + 8;
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.classList.add('open');
  }

  document.querySelectorAll('.photo-chip').forEach((chip) => {
    chip.addEventListener('mouseenter', () => showPop(chip));
    chip.addEventListener('mouseleave', scheduleHidePop);
    chip.addEventListener('focus', () => { if (!suppressPop) showPop(chip); });
    chip.addEventListener('blur', scheduleHidePop);
  });

  window.addEventListener('scroll', hidePopNow, true);
  window.addEventListener('resize', hidePopNow);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hidePopNow();
      if (lb && lb.classList.contains('open')) close();
    }
    else if (lb && lb.classList.contains('open')) {
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
    }
  });

  document.addEventListener('click', (e) => {
    const posterBtn = e.target.closest('.poster-link');
    if (posterBtn) { hidePopNow(); openLightbox(posterBtn, 0); return; }
    const btn = e.target.closest('.photo-chip');
    if (btn) { hidePopNow(); openLightbox(btn, 0); }
  });
});
