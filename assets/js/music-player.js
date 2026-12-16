/* Global music player — reads the playlist JSON emitted by _includes/music-player.html.
 * Behavior mirrors the original site: sequential / shuffle / one-loop repeat,
 * draggable progress, volume with mute recall, and [🎧 Play] queue buttons. */
document.addEventListener('DOMContentLoaded', () => {

  const state = {
    tracks: [],
    current: 0,
    playMode: 0,          // 0 sequential, 1 shuffle, 2 one-loop
    shuffled: [],
    shuffleIndex: 0,
    lastVolume: 20,
    isMuted: false,
    userSetZero: false,
    isDragging: false,
  };

  const DOM = {
    audio: document.getElementById('main-audio'),
    playBtn: document.getElementById('play-pause-btn'),
    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn'),
    progress: document.getElementById('progress-bar'),
    volume: document.getElementById('volume-slider'),
    volumeIcon: document.getElementById('volume-icon'),
    name: document.getElementById('track-name'),
    currentTime: document.getElementById('current-time'),
    duration: document.getElementById('duration'),
    modeBtn: document.getElementById('mode-btn'),
    volumeDisplay: document.getElementById('volume-display'),
    miniProgress: document.getElementById('mini-progress'),
    miniSeek: document.getElementById('mini-seek'),
  };

  if (!DOM.audio) return;

  const format = (s) => {
    if (isNaN(s)) return '0:00';
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec < 10 ? '0' + sec : sec}`;
  };

  const setProgress = (el, value) => {
    el.value = value;
    el.style.setProperty('--progress', value + '%');
  };

  // the compact bar's hairline mirrors the slider; on every size it exists but
  // only the compact media query displays it (his ask 2026-12-09). The strip
  // above it is the touch seek surface, so keep its aria value in step too.
  const setMiniProgress = (percent) => {
    if (DOM.miniProgress) DOM.miniProgress.style.width = percent + '%';
    if (DOM.miniSeek) DOM.miniSeek.setAttribute('aria-valuenow', String(Math.round(Number(percent) || 0)));
  };

  // ===== load playlist from the JSON block =====
  function extractTracks() {
    const node = document.getElementById('playlist-data');
    if (!node) return;
    let data = [];
    try { data = JSON.parse(node.textContent); } catch (e) { return; }
    const prefix = typeof window.SITE_BASE === 'string' ? window.SITE_BASE : '';
    state.tracks = data.map((t) => ({
      name: t.title,
      artist: t.artists || '', // shown in the bar as "title - artist" since 2026-11-21
      album: t.album || '',
      year: t.year != null ? String(t.year) : '', // album + year chips (Mixtape redesign 2026-12-16)
      // absolute artwork URL for the system media panel (Media Session, 2026-12-10)
      cover: t.cover ? new URL(prefix + t.cover, document.baseURI).href : '',
      file: new URL(prefix + t.audio, document.baseURI).href, // resolves relative to the page, like the browser would
    }));
  }

  // ===== shuffle =====
  function shuffleArray(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildShuffle(startIndex = 0) {
    state.shuffled = shuffleArray([...Array(state.tracks.length).keys()]);
    const pos = state.shuffled.indexOf(startIndex);
    [state.shuffled[0], state.shuffled[pos]] = [state.shuffled[pos], state.shuffled[0]];
    state.shuffleIndex = 0;
  }

  // ===== bar title: QQ-Music-style one-pass marquee =====
  // A too-long name is laid out as two copies with a gap; on track change it
  // scrolls left exactly one copy+gap — the second copy's head lands where the
  // first started, which is pixel-identical to rest, so the transform snaps
  // back with no jump and stays still. Short names keep the plain ellipsis span.
  const NAME_GAP = 48;   // px between the two occurrences
  const NAME_SPEED = 42; // px per second
  let nameTimer = 0, nameAnim = null, barNameText = '';
  function showBarName(text) {
    barNameText = text; // kept so a window resize can re-measure with the same title
    clearTimeout(nameTimer);
    if (nameAnim) { nameAnim.cancel(); nameAnim = null; }
    DOM.name.textContent = text; // plain fallback: also what reduced-motion keeps (ellipsis CSS applies)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const over = DOM.name.scrollWidth - DOM.name.clientWidth;
    if (over <= 2) return; // fits — nothing to scroll
    DOM.name.textContent = '';
    const strip = document.createElement('span');
    strip.className = 'marquee-strip';
    const copy = document.createElement('span');
    copy.textContent = text;
    const copy2 = copy.cloneNode(true);
    strip.append(copy, copy2);
    DOM.name.appendChild(strip);
    const dist = copy.offsetWidth + NAME_GAP;
    nameTimer = setTimeout(() => {
      nameAnim = strip.animate(
        [{ transform: 'translateX(0)' }, { transform: `translateX(-${dist}px)` }],
        { duration: (dist / NAME_SPEED) * 1000, easing: 'linear', fill: 'none' }
      );
      nameAnim.onfinish = () => { nameAnim = null; strip.style.transform = 'translateX(0)'; }; // identical look, seamless
    }, 400);
  }

  // Re-measure the bar title when the window width changes (his rule 2026-11-23:
  // 400ms after resizing stops, the scroll begins — that IS showBarName's own preroll:
  // every resize call clearTimeouts the pending one, so text sits still while dragging
  // and only the last call gets to animate). Fixes the stale-dist bug where widening
  // after a finished marquee could leave both copies visible, and restores the plain
  // ellipsis/text when the box grows enough for the name to fit.
  // (A "skip rebuild when the box did not change" guard was trialled the same day to
  // kill the flash of the scroll resetting on release — he said 「回退 不要啊」.)
  window.addEventListener('resize', () => showBarName(barNameText));

  // Coming back to the tab re-runs the title pass once (request 2026-11-23): WAAPI
  // kept scrolling while the tab was hidden, so on return the pass is often already
  // finished — this replays it so the name gets introduced again. showBarName's own
  // fits-or-not measurement is the "不够显示全部" condition: names that fit stay plain.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && barNameText) showBarName(barNameText);
  });

  // ===== playback =====
  function loadTrack(i, autoPlay = true) {
    const t = state.tracks[i];
    if (!t) return;
    // a fade-out belongs to the track it was started for: drop it here, and put the
    // volume back where the user set it (the ramp may have left it near zero)
    cancelRamp(false);
    DOM.audio.volume = volumeTarget();
    // switching tracks must not leave the previous song's spectrum decaying on the
    // new cover while its audio is still loading (his report 2026-12-09) — clear
    // the wave now; the 'play' event restarts it with the new track's audio. The
    // analyser also parks the old FFT between frames, so waveStart is told to
    // purge it before drawing (wave.stale).
    waveStop();
    wave.stale = true;
    state.current = i;
    // playhead memory dropped 2026-12-09 (「太麻烦了」):
    // savedAt = 0;              // new track: playhead memory restarts at 0:00
    // remember the last switched track — every path (auto-advance, prev/next,
    // queue click) funnels through here. Only the index is stored; the progress
    // bar deliberately stays per-visit (currentTime resets to 0 below).
    try { localStorage.setItem('music-last-track', String(i)); } catch (e) { /* private mode */ }
    DOM.audio.src = t.file;
    DOM.audio.currentTime = 0;
    setMiniProgress(0);   // the hairline restarts with the playhead
    DOM.audio.load();
    // was: DOM.name.textContent = t.name; — now "歌名 - 作者"
    showBarName(t.artist ? t.name + ' - ' + t.artist : t.name);
    syncMediaMetadata(t);
    if (autoPlay) DOM.audio.play().catch(() => {});
    updatePlayButton();
  }

  // Original hard cut (replaced 2026-11-04 at the user's request — he wants pause and
  // resume to settle in/out rather than switch instantly):
  //   DOM.audio.paused ? DOM.audio.play().catch(() => {}) : DOM.audio.pause();
  function softPlay() {
    if (!DOM.audio.paused) return;
    const target = volumeTarget();
    DOM.audio.volume = 0;                  // start from silence, then swell in
    DOM.audio.play().catch(() => {
      // blocked (autoplay policy / no gesture): don't leave the element at zero volume
      cancelRamp(false);
      DOM.audio.volume = volumeTarget();
    });
    rampVolume(target, FADE_IN);
  }

  function softPause() {
    if (DOM.audio.paused) return;
    if (fade.to === 0) {                   // clicked again mid fade-out → swell back, don't pause
      cancelRamp(false);
      rampVolume(volumeTarget(), FADE_IN);
      return;
    }
    rampVolume(0, FADE_OUT, () => DOM.audio.pause());
  }

  function togglePlay() {
    DOM.audio.paused ? softPlay() : softPause();
  }

  function updatePlayButton() {
    const icon = DOM.playBtn.querySelector('i');
    icon.className = DOM.audio.paused ? 'fa-solid fa-play' : 'fa-solid fa-pause';
    updateCardStates();
  }

  // ===== highlight the card of the current track =====
  // Mixtape redesign 2026-12-16: one .music-showcase disc + .music-row list
  // instead of 36 .music-card covers. The legacy grid branch is kept so the old
  // markup (commented in _pages/about.md) still works if restored.
  let shownCurrent = -1;

  // crossfade helper: the new artwork swaps in underneath right away, while a
  // ghost of the previous artwork fades out on top (0.55s, see .art-ghost)
  const ART_FADE_MS = 550;
  function spawnArtGhost(host, className, bgImage) {
    if (!host || !bgImage || bgImage === 'none') return;
    const ghost = document.createElement('span');
    ghost.className = 'art-ghost ' + className;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.backgroundImage = bgImage;
    host.appendChild(ghost);
    requestAnimationFrame(() => requestAnimationFrame(() => ghost.classList.add('is-gone')));
    setTimeout(() => ghost.remove(), ART_FADE_MS + 150);
  }

  function paintShowcase(show, t) {
    if (!t) return;
    // the info column sits beside .music-showcase inside .music-now
    const nowEl = show.closest('.music-now') || show;
    const cover = show.querySelector('.showcase-cover');
    if (cover) { cover.src = t.cover; cover.alt = t.name; }
    // artwork-tinted backdrop (card ambient + disc art, added 2026-12-16);
    // artwork changes crossfade instead of snapping (added 2026-12-17)
    if (nowEl.style) {
      const newArt = `url("${t.cover}")`;
      const prevArt = nowEl.dataset.nowArt || getComputedStyle(nowEl, '::before').backgroundImage;
      nowEl.style.setProperty('--now-art', newArt);
      if (prevArt && prevArt !== 'none' && prevArt !== newArt) {
        spawnArtGhost(nowEl, 'now-bg-ghost', prevArt);
      }
      nowEl.dataset.nowArt = t.cover;
    }
    const discArt = show.querySelector('.disc-art');
    if (discArt) {
      const newArt = `url("${t.cover}")`;
      const prevArt = getComputedStyle(discArt).backgroundImage;
      if (prevArt && prevArt !== 'none' && prevArt !== newArt) {
        spawnArtGhost(discArt.parentNode, 'disc-art', prevArt);
      }
      discArt.style.backgroundImage = newArt;
    }
    const badge = nowEl.querySelector('.music-now-badge');
    if (badge) {
      const label = [t.album, t.year].filter(Boolean).join(' ');
      badge.textContent = label;
      badge.hidden = !label;
    }
    const title = nowEl.querySelector('.music-now-title');
    if (title) title.textContent = t.name;
    const artists = nowEl.querySelector('.music-now-artists');
    if (artists) artists.textContent = t.artist;
    fitMusicList();
  }

  // ===== size the Mixtape list to the viewport =====
  // Clicking the sidebar's Mixtape link anchors #mixtape at its scroll-margin
  // top; this lets the scroll box take exactly the remaining screen, so the
  // list (and its scroll hint) ends just above the fixed player bar instead of
  // being cut off mid-row (his ask 2026-12-16).
  function fitMusicList() {
    const title = document.getElementById('mixtape');
    const list = document.querySelector('.music-list');
    if (!title || !list) return;
    const hintEl = list.nextElementSibling && list.nextElementSibling.classList.contains('scroll-hint')
      ? list.nextElementSibling : null;
    const isMobile = window.matchMedia('(max-width: 640px)').matches;
    const bar = document.getElementById('music-player-bar');
    const anchorTop = parseFloat(getComputedStyle(title).scrollMarginTop) || 0;
    const listTop = anchorTop + (list.getBoundingClientRect().top - title.getBoundingClientRect().top);
    const barH = bar ? bar.getBoundingClientRect().height : 0;
    const gap = 14; // air between the list block and the fixed bar
    const room = window.innerHeight - barH - gap - listTop;
    let hintH = 0;
    if (hintEl) {
      const wasHidden = hintEl.hidden;
      hintEl.hidden = false;
      hintH = hintEl.getBoundingClientRect().height + (parseFloat(getComputedStyle(hintEl).marginTop) || 0);
      hintEl.hidden = wasHidden;
    }
    const contentH = list.scrollHeight + 2; // + border
    if (room >= contentH) {
      list.style.maxHeight = 'none'; // the whole playlist fits on one screen
    } else {
      const fit = Math.floor(room - hintH);
      // phones cap at the CSS 300px but follow the same 120px floor as desktop,
      // so short screens get a shorter list instead of a fixed 300px block
      // desktop floor 140px (~2 tracks), mobile 77px (~1 track) since 2026-12-17
      const floor = isMobile ? 77 : 140;
      list.style.maxHeight = Math.max(floor, isMobile ? Math.min(300, fit) : fit) + 'px';
    }
    if (hintEl) hintEl.hidden = list.scrollHeight - list.clientHeight <= 1;
  }

  function updateCardStates() {
    const paused = DOM.audio.paused;
    const hasTracks = !!state.tracks.length;
    let hostMedia = null;
    document.querySelectorAll('.music-grid .music-card').forEach((card, i) => {
      const isCurrent = i === state.current && hasTracks && card.querySelector('.play-fab');
      card.classList.toggle('is-playing', !!isCurrent);
      if (isCurrent) hostMedia = card.querySelector('.work-media');
      const fab = card.querySelector('.play-fab i');
      if (fab) fab.className = (isCurrent && !paused) ? 'fa-solid fa-pause' : 'fa-solid fa-play';
    });

    const show = document.querySelector('.music-showcase');
    if (show && hasTracks) {
      const t = state.tracks[state.current];
      show.classList.toggle('is-rotating', !paused);
      const fab = show.querySelector('.play-fab');
      if (fab) {
        fab.setAttribute('data-index', String(state.current));
        fab.setAttribute('aria-label', (paused ? 'Play ' : 'Pause ') + (t ? t.name : ''));
        fab.title = paused ? 'Play' : 'Pause';
      }
      const fabIcon = fab && fab.querySelector('i');
      if (fabIcon) fabIcon.className = !paused ? 'fa-solid fa-pause' : 'fa-solid fa-play';
      if (t && show._shownIndex !== state.current) {
        show._shownIndex = state.current;
        paintShowcase(show, t);
      }
    }

    document.querySelectorAll('.music-row').forEach((row) => {
      const isCurrent = hasTracks && Number(row.getAttribute('data-index')) === state.current;
      row.classList.toggle('is-current', isCurrent);
      row.classList.toggle('is-playing', isCurrent && !paused);
      if (isCurrent) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    });

    // keep the active list row visible while the track changes (next / prev /
    // ended / restore) — scroll the list box only, never the whole page
    const listBox = document.querySelector('.music-list');
    if (listBox && hasTracks && shownCurrent !== state.current) {
      const row = listBox.querySelector(`.music-row[data-index="${state.current}"]`);
      if (row && !row.hidden) {
        const r = row.getBoundingClientRect();
        const b = listBox.getBoundingClientRect();
        if (r.top < b.top) listBox.scrollTop += r.top - b.top - 6;
        else if (r.bottom > b.bottom) listBox.scrollTop += r.bottom - b.bottom + 6;
      }
      shownCurrent = state.current;
    }

    // the playing card's cover carries the spectrum too (legacy grid only —
    // the round showcase disc stays clean)
    syncCoverWave(hostMedia);
  }

  function next() {
    if (state.playMode === 1) {
      if (state.shuffleIndex >= state.shuffled.length - 1) {
        buildShuffle(state.current);
        // buildShuffle pins the current track at position 0, so start the fresh
        // pass at position 1 — otherwise pressing next at the queue end (or an
        // auto-advance there) reloaded the same song. Kept safe for 1-track queues.
        state.shuffleIndex = state.shuffled.length > 1 ? 1 : 0;
      } else {
        state.shuffleIndex++;
      }
      return loadTrack(state.shuffled[state.shuffleIndex]);
    }
    loadTrack((state.current + 1) % state.tracks.length);
  }

  function prev() {
    if (state.playMode === 1) {
      state.shuffleIndex--;
      if (state.shuffleIndex < 0) {
        buildShuffle(state.current);
        state.shuffleIndex = state.shuffled.length - 1;
      }
      return loadTrack(state.shuffled[state.shuffleIndex]);
    }
    loadTrack((state.current - 1 + state.tracks.length) % state.tracks.length);
  }

  // ===== progress =====
  function updateProgress() {
    if (state.isDragging || !DOM.audio.duration) return;
    const percent = (DOM.audio.currentTime / DOM.audio.duration) * 100;
    setProgress(DOM.progress, percent);
    setMiniProgress(percent);
    DOM.currentTime.textContent = format(DOM.audio.currentTime);
  }

  function updateDuration() {
    DOM.duration.textContent = format(DOM.audio.duration);
  }

  DOM.progress.addEventListener('mousedown', () => { state.isDragging = true; });

  // shared preview for both seek surfaces: the wide slider and the compact
  // hairline; keeps the hidden slider, the mini line and the time label together
  function previewSeek(percent) {
    if (!DOM.audio.duration) return;
    const preview = (percent / 100) * DOM.audio.duration;
    setProgress(DOM.progress, percent);
    setMiniProgress(percent);
    DOM.currentTime.textContent = format(preview);
  }

  DOM.progress.addEventListener('input', () => {
    previewSeek(DOM.progress.value);
  });

  document.addEventListener('mouseup', () => {
    if (!state.isDragging) return;
    state.isDragging = false;
    if (!DOM.audio.duration) return;
    DOM.audio.currentTime = (DOM.progress.value / 100) * DOM.audio.duration;
  });

  // ===== compact-bar scrubbing (his ask 2026-12-10) =====
  // On the narrow layout the slider is hidden, so the 2px hairline gets an
  // invisible 16px strip: press/tap seeks, drag follows the finger. While the
  // finger is down the line thickens (see .is-seeking); no knob, no thumb.
  function percentFromPointer(e) {
    const r = DOM.miniSeek.getBoundingClientRect();
    if (!r.width) return null;
    return Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100));
  }

  if (DOM.miniSeek) {
    DOM.miniSeek.addEventListener('pointerdown', (e) => {
      if (!DOM.audio.duration) return;
      e.preventDefault();                     // no text selection / no ghost click
      state.isDragging = true;                // timeupdate must not fight the finger
      DOM.miniProgress.classList.add('is-seeking');
      const pct = percentFromPointer(e);
      if (pct != null) previewSeek(pct);
    });

    // tracked on window so a finger that slides off the strip keeps scrubbing
    window.addEventListener('pointermove', (e) => {
      if (!state.isDragging) return;
      const pct = percentFromPointer(e);
      if (pct != null) previewSeek(pct);
    });

    const endScrub = () => {
      if (!state.isDragging) return;
      state.isDragging = false;
      DOM.miniProgress.classList.remove('is-seeking');
      if (!DOM.audio.duration) return;
      DOM.audio.currentTime = (Number(DOM.progress.value) / 100) * DOM.audio.duration;
    };
    window.addEventListener('pointerup', endScrub);
    window.addEventListener('pointercancel', endScrub);
  }

  // playhead memory tried 2026-12-09 and dropped the same day (「太麻烦了」) —
  // the progress bar deliberately stays per-visit, as before:
  // let savedAt = 0;
  // let pendingSeek = null;
  // function saveProgress() {
  //   if (!state.tracks.length) return;
  //   const t = DOM.audio.currentTime;
  //   if (!Number.isFinite(t)) return;
  //   savedAt = t;
  //   try { localStorage.setItem('music-progress', JSON.stringify({ i: state.current, t })); } catch (e) { /* private mode */ }
  // }

  // ===== volume =====
  function changeVolume() {
    cancelRamp(true);            // a manual slider move always wins over a fade
    let v = Number(DOM.volume.value);
    state.userSetZero = (v === 0);
    if (v > 0) state.lastVolume = v;
    state.isMuted = false;
    DOM.audio.volume = v / 100;
    setProgress(DOM.volume, v);
    DOM.volumeDisplay.textContent = v + '%';
    updateVolumeIcon();
    // remember the level like the current track (his ask 2026-12-09); mute and
    // the pre-mute recall value stay per-visit, only the slider level persists
    try { localStorage.setItem('music-volume', String(v)); } catch (e) { /* private mode */ }
  }

  function toggleMute() {
    cancelRamp(true);            // idem: muting must not fight the fade
    state.isMuted = !state.isMuted;
    const v = state.isMuted ? 0 : (state.userSetZero ? 0 : state.lastVolume);
    DOM.audio.volume = v / 100;
    setProgress(DOM.volume, v);
    DOM.volumeDisplay.textContent = v + '%';
    updateVolumeIcon();
  }

  function updateVolumeIcon() {
    const v = DOM.volume.value;
    if (state.isMuted) DOM.volumeIcon.className = 'fa-solid fa-volume-xmark volume-icon';
    else if (v == 0) DOM.volumeIcon.className = 'fa-solid fa-volume-off volume-icon';
    else if (v < 50) DOM.volumeIcon.className = 'fa-solid fa-volume-low volume-icon';
    else DOM.volumeIcon.className = 'fa-solid fa-volume-high volume-icon';
  }

  // ===== gentle fade in / out =====
  // Pause and resume ramp the element volume instead of switching it hard, so the
  // sound swells in and settles away (and the spectrum gets its natural decay for free).
  const FADE_IN = 280;
  const FADE_OUT = 240;
  const fade = { raf: 0, to: null, end: null, watchdog: 0 };

  function volumeTarget() {
    return state.isMuted || state.userSetZero ? 0 : Number(DOM.volume.value) / 100;
  }

  // finish=true jumps to the target and still runs the pending callback (which is how a
  // queued pause survives an interrupting slider drag); finish=false drops both, used
  // when the user changes their mind mid fade-out.
  function cancelRamp(finish) {
    if (fade.raf) cancelAnimationFrame(fade.raf);
    clearTimeout(fade.watchdog);
    fade.raf = 0;
    const to = fade.to, end = fade.end;
    fade.to = null; fade.end = null;
    if (finish && to !== null) DOM.audio.volume = to;
    if (finish && end) end();
  }

  function rampVolume(to, ms, done) {
    cancelRamp(true);
    const from = DOM.audio.volume;
    if (ms <= 0 || reduceMotion.matches || from === to) {
      DOM.audio.volume = to;
      if (done) done();
      return;
    }
    const t0 = performance.now();
    fade.to = to;
    fade.end = done || null;
    const finish = () => {
      if (fade.raf) cancelAnimationFrame(fade.raf);
      clearTimeout(fade.watchdog);
      fade.raf = 0;
      const end = fade.end;
      fade.to = null; fade.end = null;
      DOM.audio.volume = to;
      if (end) end();
    };
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      DOM.audio.volume = from + (to - from) * k;
      if (k < 1) fade.raf = requestAnimationFrame(step);
      else finish();
    };
    fade.raf = requestAnimationFrame(step);
    // rAF is frozen in a background tab; without this the queued pause would never land
    fade.watchdog = setTimeout(finish, ms + 150);
  }

  // sound wave (音浪) prototype — re-applied 2026-11-04 so it can be viewed locally
  // (canonical copy also in tools/wave-effect.md)
  // ===== sound wave (Web Audio spectrum, drawn in #wave-canvas) =====
  // Built lazily on the first play so the AudioContext is created inside a user
  // gesture (autoplay policy). The canvas is a strip sitting above the player
  // bar, so the bar keeps its exact height.
  const wave = {
    canvas: document.getElementById('wave-canvas'),
    g: null,
    ac: null,
    analyser: null,
    data: null,
    raf: 0,
    dying: false,
    stale: false,     // next waveStart must purge the parked FFT from the old track
    sourceMade: false,
    unsupported: false,
    ok: false,
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // The same spectrum is also drawn on the cover of the currently playing card
  // (his ask 2026-12-09). ONE canvas is moved onto whichever cover is current,
  // so the grid carries a single extra canvas rather than 36. The bars take a
  // tint sampled from the artwork itself (his ask 2026-12-09, second pass): the
  // cover never follows the theme, so its wave shouldn't either.
  const coverWave = { canvas: null, g: null, host: null, w: 0, h: 0, color: null };

  // artwork bottom strip → a legible bar colour. Histogram over the strip
  // (a plain average mixes complementary colours into grey and loses the
  // artwork's identity), pick the most common hue family, then force enough
  // saturation and flip lightness against the strip so the bars never sink
  // into the image. Neutral artwork gets plain white / dark ink.
  function tintFromArtwork(img) {
    try {
      const N = 24;
      const s = document.createElement('canvas');
      s.width = s.height = N;
      const c = s.getContext('2d', { willReadFrequently: true });
      const sw = img.naturalWidth, sh = img.naturalHeight;
      // the bars overlay the bottom third — sample exactly that strip
      const sy = Math.round(sh * 2 / 3);
      c.drawImage(img, 0, sy, sw, sh - sy, 0, 0, N, N);
      const d = c.getImageData(0, 0, N, N).data;
      const bins = new Map();
      let lum = 0, cnt = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 200) continue;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        lum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        cnt++;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mx === 0 || (mx - mn) / mx < 0.25) continue;   // grey carries no usable hue
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        let bin = bins.get(key);
        if (!bin) bins.set(key, bin = { n: 0, r: 0, g: 0, b: 0 });
        bin.n++; bin.r += r; bin.g += g; bin.b += b;
      }
      if (!cnt) return null;
      let best = null;
      bins.forEach((bin) => { if (!best || bin.n > best.n) best = bin; });
      const light = lum / cnt > 0.55;   // bar lightness flips against the strip
      if (!best || best.n < 6) return light ? 'rgba(72, 78, 92, 0.92)' : 'rgba(255, 255, 255, 0.92)';
      const r = best.r / best.n / 255, g = best.g / best.n / 255, b = best.b / best.n / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const l = (mx + mn) / 2;
      const sat = mx === mn ? 0 : (l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn));
      const dd = mx - mn;
      let h = 0;
      if (mx === r) h = ((g - b) / dd + (g < b ? 6 : 0));
      else if (mx === g) h = (b - r) / dd + 2;
      else h = (r - g) / dd + 4;
      h *= 60;
      // hue from the artwork, then a uniform 30% white lift (his ask 2026-12-09):
      // every cover's wave reads a touch lighter and calmer, same amount everywhere
      const S = Math.max(sat, 0.55), L = light ? 0.42 : 0.7;
      const q = L < 0.5 ? L * (1 + S) : L + S - L * S;
      const p = 2 * L - q;
      const hk = h / 360;
      const hue2rgb = (t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      const w = 0.3;
      const mix = (v) => Math.round((v + (1 - v) * w) * 255);
      return `rgb(${mix(hue2rgb(hk + 1 / 3))} ${mix(hue2rgb(hk))} ${mix(hue2rgb(hk - 1 / 3))})`;
    } catch (e) {
      return null; // unreadable artwork → fall back to the theme accent
    }
  }

  function sampleCoverTint(media) {
    coverWave.color = null;
    const img = media && media.querySelector('img');
    if (!img) return;
    const read = () => {
      if (coverWave.host !== media) return; // moved on while loading
      coverWave.color = tintFromArtwork(img);
    };
    if (img.complete && img.naturalWidth) read();
    else img.addEventListener('load', read, { once: true });
  }

  function ensureCoverWave() {
    if (!coverWave.canvas) {
      coverWave.canvas = document.createElement('canvas');
      coverWave.canvas.className = 'cover-wave';
      coverWave.canvas.setAttribute('aria-hidden', 'true');
      coverWave.g = coverWave.canvas.getContext('2d');
    }
    return coverWave.canvas;
  }

  function sizeCoverWave() {
    const cv = coverWave.canvas;
    if (!cv || !coverWave.host) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = cv.getBoundingClientRect();
    cv.width = Math.max(1, Math.round(rect.width * dpr));
    cv.height = Math.max(1, Math.round(rect.height * dpr));
    coverWave.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    coverWave.w = rect.width;
    coverWave.h = rect.height;
  }

  // park the canvas on the given cover, or take it off the grid (null)
  function syncCoverWave(media) {
    if (!media) {
      if (coverWave.canvas && coverWave.canvas.parentElement) {
        coverWave.host = null;
        coverWave.canvas.parentElement.removeChild(coverWave.canvas);
      }
      return;
    }
    if (coverWave.host === media) return;
    coverWave.host = media;
    media.appendChild(ensureCoverWave());
    sizeCoverWave();
    sampleCoverTint(media);
  }

  function sizeWave() {
    if (!wave.ok || !wave.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = wave.canvas.getBoundingClientRect();
    wave.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    wave.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    wave.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    wave.w = rect.width;
    wave.h = rect.height;
  }

  // Tap the element into the graph. MUST only run while wave.ac.state === 'running':
  // a suspended context would swallow the audio (the element no longer plays
  // through the browser's own output once it is routed into the graph).
  function initWave() {
    if (!wave.canvas || wave.sourceMade || !wave.ac) return;
    wave.sourceMade = true;
    try {
      const src = wave.ac.createMediaElementSource(DOM.audio); // once per element, survives src changes
      wave.analyser = wave.ac.createAnalyser();
      wave.analyser.fftSize = 256;
      wave.analyser.smoothingTimeConstant = 0.82;
      src.connect(wave.analyser);
      wave.analyser.connect(wave.ac.destination);
      wave.data = new Uint8Array(wave.analyser.frequencyBinCount);
      wave.g = wave.canvas.getContext('2d');
      wave.ok = true;
      sizeWave();
    } catch (e) {
      wave.ok = false; // no spectrum, playback unaffected
    }
  }

  function clearWave() {
    if (wave.g && wave.canvas) wave.g.clearRect(0, 0, wave.canvas.width, wave.canvas.height);
    if (coverWave.g && coverWave.canvas) coverWave.g.clearRect(0, 0, coverWave.canvas.width, coverWave.canvas.height);
  }

  let waveFrame = 0;

  // draws the current spectrum into any 2d context — used by the bar strip and
  // by the playing card's cover (added 2026-12-09). maxH caps how far the bars
  // may rise (the cover uses a footprint band, see drawWave); tint overrides
  // the theme accent (the cover passes the artwork-sampled colour).
  function drawBarsOn(g, w, h, maxH = h, tint = null) {
    g.clearRect(0, 0, w, h);
    const step = Math.max(10, Math.round(w / 56));       // ~1 bar per 10px, never too dense
    const bars = Math.max(8, Math.floor(w / step));
    const gap = 3;
    const bw = (w - gap * (bars - 1)) / bars;
    if (!wave.accent || ++waveFrame % 30 === 0) {
      // re-read occasionally so a theme switch is picked up within ~0.5s
      wave.accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4a9eff';
    }
    // flat colour, no gradient (his ask 2026-12-09 — both waves use the solid
    // bottom colour; per-bar alpha still follows the spectrum)
    g.fillStyle = tint || wave.accent;
    // silence must look like silence: no per-bar minimum height, and bins with no
    // real signal (muted, pre-roll, quiet gaps) are skipped entirely instead of
    // leaving a faint row of stubs along the bar's edge
    const CUTOFF = 6 / 255;
    let peak = 0;
    for (let i = 0; i < bars; i++) {
      // low frequencies carry the beat, so bias the bin pick towards the start
      const bin = Math.round(Math.pow((i + 1) / bars, 1.7) * (wave.data.length - 1));
      const v = wave.data[bin] / 255;
      if (v > peak) peak = v;
      if (v < CUTOFF) continue;
      const bh = Math.min(maxH, v * v * maxH * 1.15);
      if (bh < 1) continue;
      g.globalAlpha = 0.45 + v * 0.55;
      g.fillRect(i * (bw + gap), h - bh, bw, bh); // anchored to the bar edge, grows up
    }
    g.globalAlpha = 1;
    return peak;
  }

  function drawWave() {
    wave.analyser.getByteFrequencyData(wave.data);
    const peak = drawBarsOn(wave.g, wave.w, wave.h);
    // on a cover the bars keep to a bottom footprint (~1/3 of the box, his ask
    // 2026-12-09) so the artwork reads first instead of a full-height blue wall
    if (coverWave.g && coverWave.host) drawBarsOn(coverWave.g, coverWave.w, coverWave.h, coverWave.h / 3, coverWave.color);
    // fade-out: the analyser's own smoothing settles the bars down over a few frames,
    // so pause ends up looking exactly like muting does instead of snapping blank
    if (wave.dying && peak < 6 / 255) { wave.dying = false; waveEnd(); }
  }

  function waveLoop() {
    drawWave();
    wave.raf = requestAnimationFrame(waveLoop);
  }

  function waveEnd() {
    if (wave.raf) { cancelAnimationFrame(wave.raf); wave.raf = 0; }
    clearWave();
  }

  async function waveStart() {
    if (!wave.canvas || wave.unsupported || reduceMotion.matches) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { wave.unsupported = true; return; }
    if (!wave.ac) wave.ac = new AC();
    if (wave.ac.state === 'suspended') {
      try { await wave.ac.resume(); } catch (e) { /* stays suspended */ }
    }
    // only route the audio into the graph once it can actually run — otherwise
    // the routed-but-suspended output would mute the player
    if (wave.ac.state !== 'running') return;
    initWave();
    if (!wave.ok) return;
    if (wave.stale) {
      wave.stale = false;
      // the parked FFT still holds the previous track's spectrum; swap instead
      // of blend for the first moments so no ghost bars flash on the new cover
      wave.analyser.smoothingTimeConstant = 0;
      setTimeout(() => { wave.analyser.smoothingTimeConstant = 0.82; }, 80);
    }
    wave.dying = false;          // a loop still settling from a pause just picks back up
    if (wave.raf) return;
    waveLoop();
  }

  // Unlock the AudioContext on the first real gesture. Some stricter Chromium
  // shells (vivo's built-in browser — his report 2026-12-10: no 音浪 there,
  // Chrome fine) only start a context created/resumed inside a DOM gesture
  // handler, not one created from the later 'play' event; Chrome is lenient.
  // Creating it here is silent: the audio element is only routed into the
  // graph later, and only once the context actually runs (see initWave).
  function unlockWaveContext() {
    if (!wave.canvas || wave.unsupported || reduceMotion.matches) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { wave.unsupported = true; return; }
    try {
      if (!wave.ac) wave.ac = new AC();
      if (wave.ac.state === 'suspended') wave.ac.resume().catch(() => {});
    } catch (e) { /* waveStart stays the fallback path */ }
  }
  document.addEventListener('pointerdown', unlockWaveContext, { passive: true });
  document.addEventListener('keydown', unlockWaveContext, { passive: true });

  function waveStop(fadeOut) {
    if (fadeOut && wave.raf && !reduceMotion.matches) { wave.dying = true; return; }
    wave.dying = false;
    waveEnd();
  }

  if (wave.canvas) {
    window.addEventListener('resize', () => { sizeWave(); sizeCoverWave(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) waveStop();
      else if (!DOM.audio.paused) waveStart();
    });
  }

  // ===== mode =====
  function applyMode() {
    const icon = DOM.modeBtn.querySelector('i');
    if (state.playMode === 1) buildShuffle(state.current);
    icon.className = ['fa-solid fa-repeat', 'fa-solid fa-shuffle', 'fa-solid fa-arrow-rotate-right'][state.playMode];
  }

  function toggleMode() {
    state.playMode = (state.playMode + 1) % 3;
    applyMode();
    // remember the order mode too (his ask 2026-12-09), like the track/volume
    try { localStorage.setItem('music-mode', String(state.playMode)); } catch (e) { /* private mode */ }
  }

  // ===== events =====
  DOM.playBtn.addEventListener('click', togglePlay);
  DOM.prevBtn.addEventListener('click', prev);
  DOM.nextBtn.addEventListener('click', next);
  DOM.modeBtn.addEventListener('click', toggleMode);
  DOM.volume.addEventListener('input', changeVolume);
  DOM.volumeIcon.addEventListener('click', toggleMute);
  DOM.audio.addEventListener('timeupdate', updateProgress);
  // playhead memory dropped 2026-12-09 (「太麻烦了」):
  // DOM.audio.addEventListener('timeupdate', () => {
  //   updateProgress();
  //   if (Math.abs(DOM.audio.currentTime - savedAt) >= 2.5) saveProgress();
  // });
  // DOM.audio.addEventListener('seeked', saveProgress);
  DOM.audio.addEventListener('loadedmetadata', updateDuration);
  DOM.audio.addEventListener('play', () => { updatePlayButton(); waveStart(); });
  DOM.audio.addEventListener('pause', () => { updatePlayButton(); waveStop(true); });
  // window.addEventListener('pagehide', saveProgress);
  DOM.audio.addEventListener('ended', () => {
    waveStop(true);
    if (state.playMode === 2) { DOM.audio.currentTime = 0; DOM.audio.play(); }
    else next();
  });

  // ===== keyboard: bare Space toggles playback (his ask 2026-12-10) =====
  // Only Space — ←/→/M were offered and dropped. Skipped while typing, when a
  // modifier is held and on key repeat. Buttons are NOT exempt: a focused
  // button would otherwise natively click itself on Space, so Space keeps
  // meaning play/pause everywhere (his follow-up) and preventDefault kills
  // both that click and the page scroll.
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
    togglePlay();
  });

  // ===== system media controls (Media Session, added 2026-12-10) =====
  // One API drives hardware media keys, the OS media overlay (Windows SMTC),
  // phone lock screens / notification cards and Bluetooth headsets. Every call
  // is optional: without navigator.mediaSession this block is a no-op.
  let lastPosSync = 0;

  function syncMediaMetadata(t) {
    if (!('mediaSession' in navigator) || typeof MediaMetadata !== 'function') return;
    const artwork = [];
    if (t.cover) {
      const type = /\.jpe?g$/i.test(t.cover) ? 'image/jpeg' : 'image/png';
      artwork.push({ src: t.cover, sizes: '512x512', type });
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.name,
        artist: t.artist,
        album: t.album,
        artwork,
      });
    } catch (e) { /* older engines reject the constructor — keys still work */ }
  }

  function syncMediaPosition() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const d = DOM.audio.duration;
    // Chromium throws InvalidStateError on a missing/zero duration or a
    // position past it, so guard here instead of trusting the callers
    if (!Number.isFinite(d) || d <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: d,
        position: Math.min(DOM.audio.currentTime, d),
        playbackRate: DOM.audio.playbackRate,
      });
    } catch (e) { /* ignore */ }
  }

  function initMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const seekBy = (dt) => {
      const d = DOM.audio.duration;
      if (!Number.isFinite(d)) return;
      DOM.audio.currentTime = Math.min(d, Math.max(0, DOM.audio.currentTime + dt));
    };
    // reuses the bar's own actions, so shuffle/repeat semantics stay identical
    const handlers = {
      play: softPlay,
      pause: softPause,
      previoustrack: prev,
      nexttrack: next,
      seekbackward: () => seekBy(-10),
      seekforward: () => seekBy(10),
      seekto: (e) => {
        if (e && Number.isFinite(e.seekTime)) DOM.audio.currentTime = e.seekTime;
      },
    };
    for (const [action, fn] of Object.entries(handlers)) {
      // some engines (Safari) throw for actions they don't support — skip those
      try { ms.setActionHandler(action, fn); } catch (e) { /* action unavailable */ }
    }
    ms.playbackState = DOM.audio.paused ? 'paused' : 'playing';
    DOM.audio.addEventListener('play', () => { ms.playbackState = 'playing'; syncMediaPosition(); });
    DOM.audio.addEventListener('pause', () => { ms.playbackState = 'paused'; syncMediaPosition(); });
    DOM.audio.addEventListener('seeked', syncMediaPosition);
    DOM.audio.addEventListener('timeupdate', () => {
      // the lock-screen scrubber is coarse; once a second is plenty
      const now = Date.now();
      if (now - lastPosSync < 1000) return;
      lastPosSync = now;
      syncMediaPosition();
    });
  }

  // ===== play buttons on music cards =====
  // The whole cover acts as the play button too (his ask 2026-12-09): a click
  // anywhere on .work-media (img, badge — the FAB keeps its own handler) runs
  // exactly what the round play button runs.
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.queue-track');
    const cover = btn ? null : e.target.closest('.music-card .work-media, .music-showcase .work-media');
    if (!btn && !cover) return;
    e.preventDefault();
    let idx = NaN;
    if (btn) {
      // list rows (.music-row) carry data-index directly and have no .music-card
      // wrapper — read it from the button itself; the showcase FAB works too
      idx = Number(btn.getAttribute('data-index'));
    } else {
      const card = cover.closest('.music-card, .music-showcase');
      const fab = card ? card.querySelector('.queue-track') : null;
      idx = fab ? Number(fab.getAttribute('data-index')) : NaN;
    }
    if (isNaN(idx)) return;
    // clicking the current track toggles play/pause instead of restarting
    if (idx === state.current) { togglePlay(); return; }
    if (state.playMode === 1) {
      const pos = state.shuffled.indexOf(idx);
      if (pos === -1) buildShuffle(idx); else state.shuffleIndex = pos;
    }
    loadTrack(idx, true);
  });

  // ===== filter the Mixtape list (his ask 2026-12-17) =====
  function initMusicSearch() {
    const input = document.getElementById('music-search');
    const clearBtn = document.getElementById('music-search-clear');
    const list = document.querySelector('.music-list');
    const empty = document.getElementById('music-empty');
    if (!input || !list) return;
    const rows = [...list.querySelectorAll('.music-row')];
    const haystacks = rows.map((row) => {
      const t = state.tracks[Number(row.getAttribute('data-index'))];
      const text = (t ? [t.name, t.artist, t.album, t.year].join(' ') : row.textContent).toLocaleLowerCase();
      // latin words matched by prefix (so "IVE" hits the artist but not "(Live)");
      // other scripts (Chinese, Korean…) matched as plain substrings
      return { text, words: text.match(/[a-z0-9]+/g) || [] };
    });
    const apply = () => {
      const tokens = input.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      let matches = 0;
      rows.forEach((row, i) => {
        const hit = tokens.every((tok) => {
          if (/^[a-z0-9]+$/.test(tok)) return haystacks[i].words.some((w) => w.startsWith(tok));
          return haystacks[i].text.includes(tok);
        });
        row.hidden = !hit;
        if (hit) {
          matches++;
          // visible rows are numbered 1..n while filtered; data-index (playback
          // mapping) is never touched
          const num = row.querySelector('.music-row-num');
          if (num) num.textContent = String(matches);
        }
      });
      if (empty) empty.hidden = matches > 0;
      if (clearBtn) clearBtn.hidden = !input.value;
      list.scrollTop = 0;
      fitMusicList();
    };
    input.addEventListener('input', apply);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        input.value = '';
        apply();
      }
    });
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        input.value = '';
        apply();
        input.focus();
      });
    }
  }

  // ===== bar track name: click jumps to its card =====
  // (hover pan + hover tooltip were shipped and then switched off on request
  // 2026-11-21 — kept commented in case he wants them back)
  let jumpTimer = 0;
  const nameEl = DOM.name;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  // nameEl.title = 'Jump to this song';
  // nameEl.addEventListener('mouseenter', () => {
  //   if (reduced.matches) return;
  //   const over = nameEl.scrollWidth - nameEl.clientWidth;
  //   if (over <= 2) return; // nothing is hidden — leave it still
  //   nameEl.style.transition = `text-indent ${Math.min(6, Math.max(1.5, over / 30))}s linear`;
  //   nameEl.style.textIndent = `-${over}px`;
  // });
  // nameEl.addEventListener('mouseleave', () => {
  //   nameEl.style.transition = 'none';
  //   nameEl.style.textIndent = '0';
  // });
  nameEl.addEventListener('click', () => {
    const row = document.querySelector(`.music-row[data-index="${state.current}"]`);
    const fab = document.querySelector(`.queue-track[data-index="${state.current}"]`);
    const card = fab && fab.closest('.music-card');
    const target = row || card;
    if (!target) return;
    const jumpBehavior = reduced.matches ? 'auto' : 'smooth';
    // Mixtape list: put the current row at the top of the scroll box (as close
    // to the first-row position as scroll range allows)
    const box = row && row.closest('.scroll-box');
    if (box && !row.hidden) {
      const r = row.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const padTop = parseFloat(getComputedStyle(box).paddingTop) || 0;
      box.scrollTo({
        top: box.scrollTop + (r.top - b.top) - padTop,
        behavior: jumpBehavior,
      });
    }
    // ...and land exactly where the sidebar's Mixtape nav link lands (#mixtape
    // section title aligned at its scroll-margin-top)
    const anchor = document.getElementById('mixtape');
    if (anchor) {
      anchor.scrollIntoView({ behavior: jumpBehavior, block: 'start' });
    } else {
      target.scrollIntoView({ behavior: jumpBehavior, block: 'center' });
    }
    document.querySelectorAll('.is-jumped').forEach((c) => c.classList.remove('is-jumped'));
    target.classList.add('is-jumped');
    clearTimeout(jumpTimer);
    jumpTimer = setTimeout(() => target.classList.remove('is-jumped'), 1200);
  });

  // ===== start =====
  extractTracks();
  initMusicSearch();
  // was: loadTrack(0, false) — every visit sat on the first track; now resume
  // wherever the last switch left off (bounds-checked in case the playlist shrank)
  let startIdx = 0;
  try {
    const saved = parseInt(localStorage.getItem('music-last-track'), 10);
    if (Number.isFinite(saved) && saved >= 0 && saved < state.tracks.length) startIdx = saved;
  } catch (e) { /* storage unavailable — start on the first track */ }
  if (state.tracks.length > 0) loadTrack(startIdx, false);
  // resume-playhead code dropped 2026-12-09 (「太麻烦了」) — kept for reference:
  // try {
  //   const p = JSON.parse(localStorage.getItem('music-progress') || 'null');
  //   if (p && p.i === startIdx && Number.isFinite(p.t) && p.t > 3) pendingSeek = p.t;
  // } catch (e) { /* malformed/unavailable — start at 0:00 */ }
  // if (pendingSeek != null && state.tracks.length > 0) {
  //   const apply = () => {
  //     if (DOM.audio.duration && pendingSeek < DOM.audio.duration - 5) DOM.audio.currentTime = pendingSeek;
  //     pendingSeek = null;
  //   };
  //   if (DOM.audio.readyState >= 1) apply();
  //   else DOM.audio.addEventListener('loadedmetadata', apply, { once: true });
  // }
  // restore the last volume the user set (his ask 2026-12-09), same policy as
  // music-last-track; bounds-checked, whatever the markup default was
  try {
    const savedVol = parseInt(localStorage.getItem('music-volume'), 10);
    if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 100) DOM.volume.value = String(savedVol);
  } catch (e) { /* storage unavailable — keep the markup default */ }
  changeVolume();
  // restore the play-order mode as well (his ask 2026-12-09); applyMode also
  // rebuilds the shuffle queue when shuffle was the saved mode
  try {
    const savedMode = parseInt(localStorage.getItem('music-mode'), 10);
    if (savedMode >= 0 && savedMode <= 2) state.playMode = savedMode;
  } catch (e) { /* keep sequential */ }
  applyMode();
  initMediaSession();
  setProgress(DOM.progress, 0);
  fitMusicList();
  window.addEventListener('resize', fitMusicList);
});
