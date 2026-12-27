// Runs inside the embedded player, which is a cross-origin iframe the app can't reach. The apps
// add it to every frame (MainActivity.java, electron/main.js); it wakes up only in the one
// showing the video. The website can't do this. It does four things:
// - hides text the player lays over the video (its brand, the title)
// - tries the next subtitle when the chosen file turns out to be dead or nearly empty
// - TV: moves a highlight over the player's own buttons and menus when the app forwards remote
//   keys (see src/services/playerControls.js), and hides the controls when the remote rests
// - phones: puts play / pause in the middle and drops buttons that can't work in the app
(function () {
  'use strict';
  if (window === window.top || window.__cinephilePlayer) return;
  window.__cinephilePlayer = true;

  // ---- Remote control ---------------------------------------------------------------------

  var IDLE_MS = 7000;
  var MENU_IDLE_MS = 20000; // longer: someone may be reading a list
  // Pointless on a TV, or handled by the app's own menu (episodes)
  var SKIP = [
    '#fullscreenBtn', '#pipBtn', '#castBtn', '#airplayBtn', '#dlBtn', '#volumeSlider', '#progressContainer',
    '#prevEpBtn', '#nextEpBtn', '#seasonBtn', '#episodeBtn', '#bigPlay', '.mobile-seek', '.mobile-ep-nav',
    '.player-brand', '.menu-close', 'video', 'a[href]', 'input:not([type=range])',
  ].join(',');
  var OVERLAYS = ['.cine-picker', '.continue-overlay', '.menu.open', '#sourceMenu'];

  var active = false;
  var current = null;
  var trail = []; // pressed elements, so closing a menu returns to the button that opened it
  var idleTimer = 0;
  var followTimer = 0;

  function tell(state) {
    window.top.postMessage({ type: 'CINEPHILE_PLAYER', state: state }, '*');
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  }

  function overlay() {
    for (var i = 0; i < OVERLAYS.length; i++) {
      var el = Array.prototype.find.call(document.querySelectorAll(OVERLAYS[i]), visible);
      if (el) return el;
    }
    return null;
  }

  function pointer(el) {
    return getComputedStyle(el).cursor === 'pointer';
  }

  function targets(scope) {
    return Array.prototype.filter.call((scope || document.body).querySelectorAll('*'), function (el) {
      if (el.closest('svg') || el.matches(SKIP) || (el.disabled && el.tagName !== 'SELECT')) return false;
      var control = el.matches('button, select, input[type=range]');
      if (!control && !pointer(el)) return false;
      // Only the outermost clickable part of a row
      var up = el.parentElement && el.parentElement.closest('button');
      if (up || (!control && el.parentElement && pointer(el.parentElement))) return false;
      // A TV has no file picker
      if (control && /upload/i.test(el.textContent)) return false;
      return visible(el);
    });
  }

  function highlight(el) {
    if (current && current !== el) current.classList.remove('cine-focus');
    current = el || null;
    if (!current) return;
    current.classList.add('cine-focus');
    current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Keeps the highlight on something that exists after the player redraws or changes menus. */
  function settle() {
    if (!active) return;
    var scope = overlay();
    var list = targets(scope);
    if (current && list.indexOf(current) !== -1) { highlight(current); return; }
    for (var i = trail.length - 1; i >= 0; i--) {
      if (list.indexOf(trail[i]) !== -1) {
        highlight(trail[i]);
        trail.length = i;
        return;
      }
    }
    var pick = scope
      ? list.find(function (el) { return el.matches('.active:not(.menu-tab)'); })
        || list.find(function (el) { return !el.matches('.menu-tab, [id$=Back]'); })
      : list.find(function (el) { return el.id === 'ccBtn'; });
    highlight(pick || list[0]);
  }

  function move(key) {
    if (!visible(current)) { settle(); return true; }
    var from = current.getBoundingClientRect();
    var best = null;
    var bestScore = Infinity;
    targets(overlay()).forEach(function (el) {
      if (el === current) return;
      var r = el.getBoundingClientRect();
      var dx = (r.left + r.right - from.left - from.right) / 2;
      var dy = (r.top + r.bottom - from.top - from.bottom) / 2;
      var gapX = Math.max(0, r.left - from.right, from.left - r.right);
      var gapY = Math.max(0, r.top - from.bottom, from.top - r.bottom);
      var sideways = key === 'left' || key === 'right';
      var along = key === 'left' ? -dx : key === 'right' ? dx : key === 'up' ? -dy : dy;
      if (along <= 4) return;
      // Left / right stay on the same row
      if (sideways && gapY > 0) return;
      var score = along + (sideways ? Math.abs(dy) : gapX * 2 + Math.abs(dx) * 0.1);
      if (score < bestScore) { best = el; bestScore = score; }
    });
    if (best) highlight(best);
    return Boolean(best);
  }

  /** Left / right on a slider change its value. */
  function adjust(key) {
    if (!current || !current.matches('input[type=range]')) return false;
    var dir = key === 'right' ? 1 : -1;
    var min = Number(current.min || 0);
    var max = Number(current.max || 100);
    var step = Math.max(Number(current.step) || 0, (max - min) / 20);
    current.value = String(Math.min(max, Math.max(min, Number(current.value) + dir * step)));
    current.dispatchEvent(new Event('input', { bubbles: true }));
    current.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function closePicker() {
    var picker = document.querySelector('.cine-picker');
    if (picker) picker.remove();
  }

  /**
   * A drop-down can't be opened from script, so show its options as a list. The value changes
   * once, on OK: the player searches and downloads a subtitle on every change of language.
   */
  function openPicker(select) {
    closePicker();
    if (select.disabled) return;
    var picker = document.createElement('div');
    picker.className = 'cine-picker';
    Array.prototype.forEach.call(select.options, function (option, index) {
      if (!option.value) return; // "Select language"
      var row = document.createElement('div');
      row.className = 'cine-option' + (index === select.selectedIndex ? ' active' : '');
      row.textContent = option.textContent;
      row.addEventListener('click', function () {
        closePicker();
        select.selectedIndex = index;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      picker.appendChild(row);
    });
    // The player closes its menu on clicks it thinks are outside it
    picker.addEventListener('click', function (e) { e.stopPropagation(); });
    (select.closest('.menu') || document.body).appendChild(picker);
  }

  function press(el) {
    if (!el) return;
    trail.push(el);
    if (el.tagName === 'SELECT') openPicker(el);
    else el.click();
    // Many titles have no subtitles built in, only "Off": go straight to searching for some
    if (el.id === 'ccBtn' && visible(document.getElementById('subList'))
      && document.querySelectorAll('#subList .menu-item').length < 2) {
      var search = document.querySelector('#ccMenu .menu-tab[data-tab=search]');
      if (search) search.click();
    }
    settle();
    setTimeout(settle, 120);
  }

  function open() {
    active = true;
    // The player also changes its menus on its own, e.g. after loading a subtitle
    clearInterval(followTimer);
    followTimer = setInterval(function () { if (!visible(current)) settle(); }, 400);
    document.documentElement.classList.add('cine-remote');
    settle();
  }

  function close() {
    active = false;
    closePicker();
    clearTimeout(idleTimer);
    clearInterval(followTimer);
    highlight(null);
    trail = [];
    document.documentElement.classList.remove('cine-remote');
    tell('closed');
  }

  function back() {
    var scope = overlay();
    if (!scope || scope.matches('.continue-overlay')) { close(); return; }
    if (scope.matches('.cine-picker')) { closePicker(); settle(); return; }
    var up = Array.prototype.find.call(scope.querySelectorAll('[id$=Back]'), visible);
    var dismiss = up || scope.querySelector('.menu-close') || document.getElementById('sourceBtn');
    if (!dismiss) { close(); return; }
    dismiss.click();
    settle();
  }

  function openMenu(name) {
    open();
    closePicker();
    var scope = overlay();
    if (scope && scope.querySelector('.menu-close')) scope.querySelector('.menu-close').click();
    press(document.getElementById(name === 'subtitles' ? 'ccBtn' : 'settingsBtn'));
    if (name === 'quality') press(document.getElementById('qualityItem'));
  }

  /** Left / right jump through a long list. */
  function page(key) {
    for (var i = 0; i < 6; i++) move(key === 'right' ? 'down' : 'up');
  }

  function onKey(key) {
    if (key === 'open') open();
    else if (key === 'subtitles' || key === 'quality') openMenu(key);
    else if (!active) { tell('closed'); return; }
    else if (key === 'ok') press(current);
    else if (key === 'back') back();
    else if ((key === 'left' || key === 'right') && adjust(key)) { /* changed a value */ }
    else if ((key === 'left' || key === 'right') && document.querySelector('.cine-picker')) page(key);
    // Up from the button bar goes back to the video
    else if (!move(key) && key === 'up' && !overlay()) close();

    if (!active) return;
    tell('open');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (overlay()) idleTimer = setTimeout(leave, MENU_IDLE_MS - IDLE_MS);
      else close();
    }, IDLE_MS);
  }

  /** Closes whatever is open, one level at a time, and gives the remote back to the video. */
  function leave() {
    for (var i = 0; i < 5 && active; i++) back();
    if (active) close();
  }

  // ---- TV: hiding the controls --------------------------------------------------------------
  // The player hides them only after a mouse stops moving, or a few seconds after a touch. A TV
  // has neither: the tap that gives the player the remote leaves it "hovered" for good. So on a
  // TV they show after a key press, and otherwise stay hidden while the video plays.
  var AWAKE_MS = 4000;
  var sleepTimer = 0;

  function wake() {
    document.documentElement.classList.add('cine-awake');
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(function () {
      document.documentElement.classList.remove('cine-awake');
    }, AWAKE_MS);
  }

  function setUpTv() {
    if (document.documentElement.classList.contains('cine-tv')) return;
    document.documentElement.classList.add('cine-tv');
    document.addEventListener('keydown', wake, true);
    // Media events don't bubble, but they can be captured. Covers a replaced video element too.
    ['play', 'pause', 'seeking'].forEach(function (name) { document.addEventListener(name, wake, true); });
    wake();
  }

  // ---- Phones: button placement -------------------------------------------------------------
  function setUpTouch() {
    var wrapper = document.querySelector('.player-wrapper');
    var play = document.getElementById('playBtn');
    if (!wrapper || !play || !document.getElementById('mobileSeekBack')) return; // the player changed
    document.documentElement.classList.add('cine-touch');
    // As one of the middle buttons it shows, hides and takes taps together with the 10 s ones
    play.classList.add('mobile-seek', 'cine-play');
    wrapper.appendChild(play);
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.top || !event.data || event.data.type !== 'CINEPHILE_REMOTE') return;
    if (event.data.key === 'tv') setUpTv();
    else if (event.data.key === 'touch') setUpTouch();
    else onKey(event.data.key);
  });

  // ---- Subtitles that don't work -----------------------------------------------------------
  // OpenSubtitles lists files it can no longer serve, and files with only a film's few foreign
  // lines. The player gives up on the first kind, sometimes without a word, and shows the second
  // as "on" though nothing appears. So try the next few results the way the viewer would. Kept
  // low: downloads are limited to 10 a day.
  var MAX_RETRIES = 3;
  var GIVE_UP_MS = 30000;
  var MIN_LINES = 20;
  var MIN_BYTES = 2000;
  var attempt = 0;
  var retrying = false;

  /* global state, displaySubtitleResults, dismissToast, showToast */
  function loadingSubtitle() {
    var select = document.getElementById('langSelect');
    if (select && select.disabled) return true;
    try {
      if (state.subtitleLoadingLock) return true;
    } catch { /* the player changed: go by what is on screen */ }
    var note = document.querySelector('#searchResults .search-loading');
    return Boolean(note && !/matched/i.test(note.textContent)) || visible(document.querySelector('.search-loading-overlay'));
  }

  function activeSubtitle() {
    var item = document.querySelector('#subList .menu-item.active');
    return item && Number(item.dataset.idx) >= 0 ? item.textContent : '';
  }

  /** A full-length video with only a handful of subtitle lines. */
  function nearlyEmpty() {
    var video = document.querySelector('video');
    try {
      return state.activeSubIdx >= 0 && state.currentCues.length < MIN_LINES && video.duration > 600;
    } catch {
      return false;
    }
  }

  function worthTrying(row) {
    try {
      var info = state.searchResults[Number(row.dataset.idx)];
      return info.SubForeignPartsOnly !== '1' && !(Number(info.SubSize) < MIN_BYTES);
    } catch {
      return true;
    }
  }

  function failed(kind, before, name) {
    var now = activeSubtitle();
    if (now && now !== before && nearlyEmpty()) return true;
    if (now && (now !== before || (name && now.indexOf(name) !== -1))) return false;
    // The search button alone loads nothing unless it found a match
    if (kind !== 'search') return true;
    var toast = document.querySelector('.player-toast.show');
    var note = document.querySelector('#searchResults .search-loading');
    return Boolean((toast && /fail/i.test(toast.textContent)) || (note && /matched/i.test(note.textContent)));
  }

  function results() {
    var rows = document.querySelectorAll('#searchResults .search-result');
    if (!rows.length) {
      // Stuck on "Auto-matched": the results are there but were never listed
      try {
        if (state.searchResults && state.searchResults.length) displaySubtitleResults(state.searchResults);
      } catch { /* nothing to list */ }
      rows = document.querySelectorAll('#searchResults .search-result');
    }
    return Array.prototype.slice.call(rows);
  }

  function explain(count) {
    if (!count) return; // no results at all: the player says so itself
    var text = "Couldn't load these subtitles. OpenSubtitles allows about 10 downloads a day, so try again tomorrow or pick another language.";
    try {
      // The player deletes a notice that replaces another one, so clear the old one first
      dismissToast();
      setTimeout(function () { showToast(text, 9000); }, 400);
    } catch { /* the player changed */ }
  }

  function watchSubtitle(kind, picked) {
    var id = ++attempt;
    var before = activeSubtitle();
    var tried = [];
    var row = picked;
    var started = Date.now();
    var idle = 0;
    var nameOf = function (el) {
      var label = el && el.querySelector('.search-result-name');
      return label ? label.textContent : '';
    };
    var check = setInterval(function () {
      if (id !== attempt) { clearInterval(check); return; }
      if (Date.now() - started > GIVE_UP_MS) { clearInterval(check); explain(tried.length); return; }
      idle = loadingSubtitle() ? 0 : idle + 1;
      if (idle < 3) return;
      idle = 0;
      if (!failed(kind, before, nameOf(row))) { clearInterval(check); return; }
      var rows = results();
      // After a silent failure the player still ticks the file it could not load
      if (!row) row = rows.find(function (el) { return el.matches('.loaded'); });
      if (row) {
        tried.push(row.dataset.idx);
        rows.forEach(function (el) {
          if (el.dataset.idx !== row.dataset.idx) return;
          el.classList.remove('loaded');
          var mark = el.querySelector('.search-result-dl');
          if (mark) mark.textContent = '✕';
        });
      }
      var next = rows.find(function (el) { return tried.indexOf(el.dataset.idx) === -1 && worthTrying(el); });
      if (!next || tried.length > MAX_RETRIES) { clearInterval(check); explain(tried.length); return; }
      kind = 'result';
      row = next;
      retrying = true;
      next.click();
      retrying = false;
    }, 200);
  }

  function watchSubtitles() {
    document.addEventListener('change', function (e) {
      if (e.target.id === 'langSelect') watchSubtitle('language', null);
    }, true);
    document.addEventListener('click', function (e) {
      if (retrying || !e.target.closest) return;
      var row = e.target.closest('.search-result');
      if (row) watchSubtitle('result', row);
      else if (e.target.closest('#searchBtn')) watchSubtitle('search', null);
      // Choosing a track, or Off, ends any retrying
      else if (e.target.closest('#subList .menu-item')) attempt += 1;
    }, true);
  }

  // ---- Text over the video ------------------------------------------------------------------
  // Known labels go through CSS. Anything new is judged by where it is: small text or a link
  // near the top or bottom edge. Things the viewer needs are never touched.
  var LABELS = '.player-brand, .video-title-area';
  var NEEDED = /sub|caption|control|progress|thumb|tooltip|menu|dropdown|selector|error|load|spin|skip|next|resume|continue|cast|toast|notice|volume|seek|play-|dl-/i;

  function isLabel(el, frame) {
    for (var up = el; up && up !== frame; up = up.parentElement) {
      if (NEEDED.test(up.id + ' ' + (up.getAttribute('class') || '')) || up.matches('button')) return false;
    }
    if (el.querySelector('button, input, select, video')) return false;
    var position = getComputedStyle(el).position;
    if (position !== 'absolute' && position !== 'fixed') return false;
    var text = (el.textContent || '').trim();
    if (!text && !(el.matches('a[href], img') || el.querySelector('a[href], img'))) return false;
    var box = frame.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.height > box.height * 0.2 || text.length > 120) return false;
    var middle = (r.top + r.height / 2 - box.top) / box.height;
    return middle < 0.2 || middle > 0.8;
  }

  function hideLabels() {
    var video = document.querySelector('video');
    var frame = video && (video.closest('.player-wrapper') || video.parentElement);
    if (!frame) return;
    var roots = frame.contains(document.body) ? [frame] : [frame, document.body];
    roots.forEach(function (root) {
      var all = root === document.body ? root.children : root.querySelectorAll('*');
      Array.prototype.forEach.call(all, function (el) {
        if (el !== frame && !el.contains(frame) && !el.closest('svg') && isLabel(el, frame)) {
          el.style.setProperty('display', 'none', 'important');
        }
      });
    });
  }

  function watchLabels() {
    var queued = false;
    var run = function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; hideLabels(); }, 300);
    };
    hideLabels();
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
    // Labels that were there all along and only get shown later
    setInterval(hideLabels, 3000);
  }

  /** `part` of the player on a TV whose remote is resting while the video plays. */
  function awake(part) {
    return 'html.cine-tv:not(.cine-awake):not(.cine-remote) .player-wrapper.player-wrapper:not(.paused) ' + part + part;
  }

  // Play in the middle, time on the left, menus and full screen on the right, all 44px or more.
  // No Cast button: Android's in-app browser has no Cast support, so it only ever fails.
  var TOUCH_STYLE = [
    '#castBtn, .big-play.big-play{display:none!important}',
    '.mobile-seek.mobile-seek{top:50%;width:56px;height:56px;min-width:0;min-height:0}',
    '.mobile-seek-back.mobile-seek{left:calc(50% - 124px)}',
    '.mobile-seek-forward.mobile-seek{right:calc(50% - 124px)}',
    '.cine-play.mobile-seek{left:50%;width:68px;height:68px;padding:0;background:rgba(0,0,0,.6);transform:translate(-50%,-50%)}',
    '.cine-play.mobile-seek:active{transform:translate(-50%,-50%) scale(.95)}',
    '.cine-play.mobile-seek svg{width:40px;height:40px}',
    '.player-wrapper.paused .mobile-seek{display:flex}',
    '.player-wrapper.loading .cine-play.cine-play{display:none}',
    '.controls-row .time-display{order:1;margin:0 auto 0 0}',
    '.controls-row .volume-container{order:2}',
    '.controls-row .ctrl-btn{width:44px;height:44px;min-width:44px;min-height:44px}',
  ].map(function (rule) {
    var parts = rule.split('{');
    return parts[0].split(',').map(function (one) { return 'html.cine-touch ' + one.trim(); }).join(',') + '{' + parts[1];
  }).join('')
    // The tap that brings the buttons up must not also press the one that appears under the finger
    + '@keyframes cine-arm{0%,99%{pointer-events:none}}html.cine-touch .mobile-seek{animation:cine-arm .4s}'
    // A phone held upright: the video is short, so keep clear of the progress bar
    + '@media (max-height:300px){html.cine-touch .mobile-seek.mobile-seek{top:40%}}'
    // Held sideways: away from rounded corners and the camera
    + '@media (orientation:landscape) and (min-height:301px){html.cine-touch .player-wrapper .controls{padding:0 32px 16px}}';

  function addStyle() {
    var style = document.createElement('style');
    // The repeated classes outrank the player's own "hide when idle" rules
    style.textContent =
      LABELS + '{display:none!important}'
      + 'html.cine-remote .player-wrapper .controls.controls.controls,'
      + 'html.cine-remote .player-wrapper .gradient-bottom.gradient-bottom.gradient-bottom'
      + '{opacity:1!important;pointer-events:auto!important}'
      + awake('.controls') + ',' + awake('.gradient-bottom') + ',' + awake('.gradient-top')
      + '{opacity:0!important;pointer-events:none!important}'
      + TOUCH_STYLE
      + '.cine-picker{position:absolute;inset:0;z-index:5;overflow-y:auto;padding:8px;background:#141414;border-radius:inherit}'
      + '.cine-option{padding:10px 12px;border-radius:6px;color:#fff;font-size:14px;cursor:pointer}'
      + '.cine-option.active{color:var(--primary,#f5c451)}'
      + '.cine-focus.cine-focus{outline:3px solid #fff!important;outline-offset:-3px!important;'
      + 'background-color:rgba(255,255,255,.24)!important}';
    document.documentElement.appendChild(style);
  }

  // Announce this frame once it really is the player: a large video with controls
  var styled = false;
  var tries = 0;
  var timer = setInterval(function () {
    tries += 1;
    var video = document.querySelector('video');
    if (video && !styled) {
      styled = true;
      addStyle();
      watchLabels();
      watchSubtitles();
    }
    var found = video && video.getBoundingClientRect().width > window.innerWidth / 2 && window.innerWidth > 300
      && document.getElementById('settingsBtn') && document.getElementById('ccBtn');
    if (!found && tries < 480) return;
    clearInterval(timer);
    if (!found) return;
    tell('ready');
  }, 250);
})();
