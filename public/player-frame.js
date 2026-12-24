// Runs inside the embedded player, which is a cross-origin iframe the app can't reach. The apps
// add it to every frame (MainActivity.java, electron/main.js); it wakes up only in the one
// showing the video. The website can't do this. It does two things:
// - hides text the player lays over the video (its brand, the title)
// - TV: moves a highlight over the player's own buttons and menus when the app forwards remote
//   keys (see src/services/playerControls.js)
(function () {
  'use strict';
  if (window === window.top || window.__cinephilePlayer) return;
  window.__cinephilePlayer = true;

  // ---- Remote control ---------------------------------------------------------------------

  var IDLE_MS = 7000;
  // Pointless on a TV, or handled by the app's own menu (episodes)
  var SKIP = [
    '#fullscreenBtn', '#pipBtn', '#castBtn', '#airplayBtn', '#dlBtn', '#volumeSlider', '#progressContainer',
    '#prevEpBtn', '#nextEpBtn', '#seasonBtn', '#episodeBtn', '#bigPlay', '.mobile-seek', '.mobile-ep-nav',
    '.player-brand', '.menu-close', 'video', 'a[href]', 'input:not([type=range])',
  ].join(',');
  var OVERLAYS = ['.continue-overlay', '.menu.open', '#sourceMenu'];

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
      if (el.closest('svg') || el.matches(SKIP) || el.disabled) return false;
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

  /** Left / right on a slider or drop-down change its value. */
  function adjust(key) {
    if (!current || !current.matches('input[type=range], select')) return false;
    var dir = key === 'right' ? 1 : -1;
    if (current.tagName === 'SELECT') {
      var next = current.selectedIndex + dir;
      if (next < 0 || next >= current.options.length) return true;
      current.selectedIndex = next;
    } else {
      var min = Number(current.min || 0);
      var max = Number(current.max || 100);
      var step = Math.max(Number(current.step) || 0, (max - min) / 20);
      current.value = String(Math.min(max, Math.max(min, Number(current.value) + dir * step)));
    }
    current.dispatchEvent(new Event('input', { bubbles: true }));
    current.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function press(el) {
    if (!el) return;
    trail.push(el);
    el.click();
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
    var up = Array.prototype.find.call(scope.querySelectorAll('[id$=Back]'), visible);
    var dismiss = up || scope.querySelector('.menu-close') || document.getElementById('sourceBtn');
    if (!dismiss) { close(); return; }
    dismiss.click();
    settle();
  }

  function openMenu(name) {
    open();
    var scope = overlay();
    if (scope && scope.querySelector('.menu-close')) scope.querySelector('.menu-close').click();
    press(document.getElementById(name === 'subtitles' ? 'ccBtn' : 'settingsBtn'));
    if (name === 'quality') press(document.getElementById('qualityItem'));
  }

  function onKey(key) {
    if (key === 'open') open();
    else if (key === 'subtitles' || key === 'quality') openMenu(key);
    else if (!active) { tell('closed'); return; }
    else if (key === 'ok') press(current);
    else if (key === 'back') back();
    else if ((key === 'left' || key === 'right') && adjust(key)) { /* changed a value */ }
    // Up from the button bar goes back to the video
    else if (!move(key) && key === 'up' && !overlay()) close();

    if (!active) return;
    tell('open');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function idle() {
      if (overlay()) idleTimer = setTimeout(idle, IDLE_MS);
      else close();
    }, IDLE_MS);
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.top || !event.data || event.data.type !== 'CINEPHILE_REMOTE') return;
    onKey(event.data.key);
  });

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

  function addStyle() {
    var style = document.createElement('style');
    // The repeated classes outrank the player's own "hide when idle" rules
    style.textContent =
      LABELS + '{display:none!important}'
      + 'html.cine-remote .player-wrapper .controls.controls.controls,'
      + 'html.cine-remote .player-wrapper .gradient-bottom.gradient-bottom.gradient-bottom'
      + '{opacity:1!important;pointer-events:auto!important}'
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
    }
    var found = video && video.getBoundingClientRect().width > window.innerWidth / 2 && window.innerWidth > 300
      && document.getElementById('settingsBtn') && document.getElementById('ccBtn');
    if (!found && tries < 480) return;
    clearInterval(timer);
    if (!found) return;
    tell('ready');
  }, 250);
})();
