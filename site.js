/* MythKite Animation: mythkite.com
   Three jobs: play the silent intro at the top of the page, bring things onto the screen as the visitor
   scrolls, and fill the Films section from YouTube. */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ settings */

  var CHANNEL_URL = 'https://www.youtube.com/@MythKite';
  /* The channel's "uploads" playlist: every public video, newest first. YouTube keeps it up to date,
     so a new film shows on the site with nothing to edit. (Channel id UC224s5v8CRbm71Z1n_cWnaA.) */
  var UPLOADS_PLAYLIST = 'UU224s5v8CRbm71Z1n_cWnaA';
  var INTRO_SPEED = 0.7;           // 1 is the film's own speed (8 seconds); 0.7 plays it in about 11
  var MAX_FILMS = 24;              // how many films the grid lists; the player can still reach the rest

  /* On this computer only, "?demo=PLAYLIST_ID" previews the Films section with another playlist. */
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    var demo = new URLSearchParams(location.search).get('demo');
    if (demo && /^[\w-]{10,60}$/.test(demo)) UPLOADS_PLAYLIST = demo;
  }

  var root = document.documentElement;
  var motion = root.classList.contains('motion');     // false when the visitor has asked for less motion
  var showAll = root.getAttribute('data-show') !== 'opening';   // "opening": only the top of the page is shown for now

  /* ================================================================== 1. the intro */

  var hero = document.querySelector('.hero');
  var video = document.querySelector('.intro');
  var btnPlay = document.getElementById('intro-play');
  var waitTimer = null;
  var loadedShape = null;

  function shape() {               // "wide" or "tall": which film fits this screen (set in styles.css)
    return getComputedStyle(hero).getPropertyValue('--shape').trim() === 'tall' ? 'tall' : 'wide';
  }

  function show(state) {           // "pending", "playing" or "done"
    if (state === 'done') root.removeAttribute('data-intro'); else root.setAttribute('data-intro', state);
    btnPlay.hidden = state !== 'done';
  }

  function finish() {              // rest on the still logo
    clearTimeout(waitTimer);
    video.pause();
    try { sessionStorage.setItem('mythkite-intro-seen', '1'); } catch (e) {}
    show('done');
  }

  function start() {
    clearTimeout(waitTimer);
    var s = shape();
    if (loadedShape !== s) {
      loadedShape = s;
      video.src = 'assets/intro-' + s + '.mp4';
      video.load();
    }
    video.muted = true;            // the files have no sound track; this keeps browsers happy to autoplay
    video.defaultPlaybackRate = INTRO_SPEED;
    video.playbackRate = INTRO_SPEED;
    try { video.currentTime = 0; } catch (e) {}
    show('pending');
    // If the film cannot start within a few seconds (slow connection), show the still logo instead.
    waitTimer = setTimeout(finish, 6000);
    var p = video.play();
    video.playbackRate = INTRO_SPEED;
    if (p && p.catch) p.catch(function () { finish(); });   // the browser refused to play: show the still
  }

  function idle() { return !root.hasAttribute('data-intro'); }

  video.addEventListener('playing', function () {
    clearTimeout(waitTimer);
    show('playing');
  });
  video.addEventListener('ended', finish);
  video.addEventListener('error', finish);

  // A cursor moving onto the painting plays it again. A tap does the same on a touch screen.
  if (motion) {
    hero.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && idle()) start(); });
    hero.addEventListener('click', function (e) { if (idle() && !e.target.closest('a, button')) start(); });
    // Where a cursor can do it, the button is only for keyboard users.
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) btnPlay.classList.add('quiet');
  }
  btnPlay.addEventListener('click', function () { if (idle()) start(); });

  // Turning the screen mid-film changes which film fits: end on the still instead of stretching it.
  window.addEventListener('resize', function () {
    if (root.getAttribute('data-intro') === 'playing' && loadedShape !== shape()) finish();
  });

  if (motion && root.getAttribute('data-intro') === 'pending') start();
  else show('done');

  /* ================================================================== 2. arriving on screen */

  // Words that "settle": each word gets its own span so they can arrive one after another.
  Array.prototype.forEach.call(document.querySelectorAll('[data-settle]'), function (el) {
    var words = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    words.forEach(function (w, i) {
      var s = document.createElement('span');
      s.className = 'w';
      s.style.setProperty('--i', i);
      s.textContent = w;
      el.appendChild(s);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
  });

  // A folded thing has no size on screen until it opens, so the browser cannot tell when it comes into view.
  // Its holder (data-unfold) is watched instead, and opens every folded thing inside it.
  var arriving = document.querySelectorAll('[data-settle], [data-fade], [data-unfold]');
  function arrive(el) {
    el.classList.add('in');
    Array.prototype.forEach.call(el.querySelectorAll('[data-fold]'), function (f) { f.classList.add('in'); });
  }
  if (motion && 'IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { arrive(e.target); seen.unobserve(e.target); }
      });
    }, { threshold: 0.2 });
    Array.prototype.forEach.call(arriving, function (el) { seen.observe(el); });
  } else {
    Array.prototype.forEach.call(arriving, arrive);
  }

  // The bar appears once the opening has scrolled away.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      root.classList.toggle('nav-on', !entries[0].isIntersecting);
    }).observe(hero);
  }

  // The genre line: a second copy of the list lets the row loop without a seam.
  var track = document.querySelector('.genres-track');
  if (motion && track && showAll) {
    var list = track.querySelector('.genres-list');
    var copy = list.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.removeAttribute('aria-label');
    list.classList.add('loop'); copy.classList.add('loop');
    track.appendChild(copy);
    track.classList.add('loop');
  }

  /* ================================================================== 3. the films */

  var player = document.getElementById('player');
  var frame = document.getElementById('player-frame');
  var note = document.getElementById('player-note-text');
  var grid = document.getElementById('film-grid');
  var yt = null;
  var settled = false;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function say(state, heading, line, linkText) {
    player.setAttribute('data-state', state);
    note.textContent = '';
    note.appendChild(el('p', 'subheading', heading));
    if (line) note.appendChild(el('p', 'small', line));
    var p = el('p');
    var a = el('a', 'text-link', linkText);
    a.href = CHANNEL_URL;
    a.rel = 'noopener';
    p.appendChild(a);
    note.appendChild(p);
  }

  function showEmpty() {           // the channel has no public videos yet
    if (settled) return; settled = true;
    if (yt && yt.destroy) { try { yt.destroy(); } catch (e) {} }
    say('empty', 'No films yet.', 'When I upload one to YouTube, it will play here.', 'Subscribe on YouTube');
  }

  function showOffline() {         // YouTube could not be reached from this browser
    if (settled) return; settled = true;
    say('offline', 'The films are on YouTube.', 'The player did not load here.', 'Watch on YouTube');
  }

  function showFilms(ids) {
    if (settled) return; settled = true;
    player.setAttribute('data-state', 'ready');
    if (ids.length < 2) return;    // one film needs no list under it
    ids.slice(0, MAX_FILMS).forEach(function (id, i) {
      var li = el('li');
      var b = el('button', 'film');
      b.type = 'button';
      var thumb = el('span', 'film-thumb');
      var img = new Image();
      img.alt = '';
      img.loading = 'lazy';
      img.width = 480; img.height = 360;
      img.src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
      thumb.appendChild(img);
      var title = el('span', 'film-title');
      b.appendChild(thumb); b.appendChild(title);
      b.setAttribute('aria-label', 'Play film ' + (i + 1));
      b.addEventListener('click', function () {
        yt.playVideoAt(i);
        player.scrollIntoView({ behavior: motion ? 'smooth' : 'auto', block: 'center' });
      });
      li.appendChild(b); grid.appendChild(li);
      // The film's title, from YouTube's public title service. If it does not answer, the picture stands alone.
      fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d && d.title) { title.textContent = d.title; b.setAttribute('aria-label', 'Play ' + d.title); } })
        .catch(function () {});
    });
    grid.hidden = false;
    markCurrent();
  }

  function markCurrent() {
    if (!yt || !yt.getPlaylistIndex || grid.hidden) return;
    var now = yt.getPlaylistIndex();
    Array.prototype.forEach.call(grid.querySelectorAll('.film'), function (b, i) {
      if (i === now) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  function readPlaylist(triesLeft) {
    if (settled) return;
    var ids = yt.getPlaylist && yt.getPlaylist();
    if (ids && ids.length) return showFilms(ids);
    if (triesLeft > 0) return setTimeout(function () { readPlaylist(triesLeft - 1); }, 250);
    showEmpty();
  }

  function loadFilms() {
    var giveUp = setTimeout(showOffline, 12000);
    window.onYouTubeIframeAPIReady = function () {
      var holder = el('div');
      frame.appendChild(holder);
      yt = new YT.Player(holder, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        playerVars: { listType: 'playlist', list: UPLOADS_PLAYLIST, rel: 0, playsinline: 1 },
        events: {
          onReady: function () { clearTimeout(giveUp); readPlaylist(16); },
          onError: function () { clearTimeout(giveUp); if (!settled) showEmpty(); },
          onStateChange: markCurrent
        }
      });
      var f = frame.querySelector('iframe');
      if (f) f.title = 'MythKite Animation films on YouTube';
    };
    var s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = function () { clearTimeout(giveUp); showOffline(); };
    document.head.appendChild(s);
  }

  // Wait until the visitor is near the Films section, so the top of the page loads fast.
  if (!showAll) {
    // Films is switched off for now: nothing is loaded from YouTube.
  } else if ('IntersectionObserver' in window) {
    var near = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) { near.disconnect(); loadFilms(); }
    }, { rootMargin: '100% 0px' });
    near.observe(player);
  } else {
    loadFilms();
  }
})();
