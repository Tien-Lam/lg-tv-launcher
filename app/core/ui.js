/*
 * Small helpers for drawing. Sizes are given in design pixels, on a 1920x1080
 * screen, and written as rem: the shell sets 1rem to 100 of them.
 */
(function () {
  var Launcher = window.Launcher = window.Launcher || {};
  var SVG = 'http://www.w3.org/2000/svg';
  var ui = Launcher.ui = {};

  ui.px = function (n) { return (Math.round(n * 10) / 1000) + 'rem'; };

  // el('div', 'tile big', 'Text', parent): class, text and parent may be left out.
  ui.el = function (tag, cls, text, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };

  ui.clear = function (e) { while (e.firstChild) e.removeChild(e.firstChild); return e; };

  ui.toggle = function (e, cls, on) {
    if (on) e.classList.add(cls); else e.classList.remove(cls);
  };

  ui.place = function (e, box) {
    for (var k in box) if (box.hasOwnProperty(k)) e.style[k] = ui.px(box[k]);
    return e;
  };

  // Writes a name that breaks between words only, never inside one like DP-UB820.
  ui.words = function (e, name) {
    ui.clear(e);
    name.split(' ').forEach(function (word, i) {
      if (i) e.appendChild(document.createTextNode(' '));
      ui.el('span', word.length > 14 ? '' : 'word', word, e);
    });
    return e;
  };

  // Gives a name written by words() the first of these sizes at which it is no wider than
  // its place and tooTall(e, size) is false. Its words may break where even the last is too large.
  ui.fitName = function (e, sizes, tooTall) {
    ui.toggle(e, 'loose', false);
    for (var i = 0; i < sizes.length; i++) {
      e.style.fontSize = ui.px(sizes[i]);
      if (e.scrollWidth <= e.clientWidth + 1 && !tooTall(e, sizes[i])) return;
    }
    ui.toggle(e, 'loose', true);
  };

  // Calls back once the typefaces are there, for a layout that measures its text.
  ui.whenFontsLoad = function (cb) {
    var fonts = document.fonts, ready = fonts && fonts.ready;
    if (typeof ready === 'function') ready = fonts.ready(); // As in the oldest TVs' browser.
    if (ready && ready.then) ready.then(cb);
  };

  // A name too long for its one line loses the maker, whose picture is beside it.
  // Not Apple: "TV 4K" says less than "Apple TV...". Call it once e is on the page.
  ui.shorten = function (e, input) {
    var brand = input.device && input.device.brand, name = input.name;
    if (e.textContent !== name) e.textContent = name;
    if (e.scrollWidth <= e.clientWidth || !brand || brand === 'Apple') return;
    if (name.toLowerCase().indexOf(brand.toLowerCase() + ' ') === 0) e.textContent = name.slice(brand.length + 1);
  };

  // Scrolls something by its transform. A held key moves it before it has arrived,
  // which would leave the focus out of sight, so then it goes there at once.
  ui.slide = function (e, transform) {
    var now = new Date().getTime(), last = e.slid || { to: '', at: 0 };
    if (last.to === transform) return;
    e.style.transition = now - last.at < 250 ? 'none' : '';
    e.style.transform = transform;
    e.slid = { to: transform, at: now };
  };

  // The first of `fit` things in sight, moved from `first` only as far as shows `at`. What
  // is in sight already stays put, so that it does not slide away under the pointer.
  ui.inSight = function (first, at, fit, count) {
    return Math.max(0, Math.min(Math.max(at - fit + 1, Math.min(first, at)), count - fit));
  };

  // The largest { w, h } with thing's shape inside a box.
  ui.fit = function (thing, w, h) {
    var r = Math.min(w / (thing.w || 1), h / (thing.h || 1));
    return { w: thing.w * r, h: thing.h * r };
  };

  // The most a picture is enlarged: a small one looks blurred beyond this.
  ui.ZOOM = 2;

  // Shows a picture in an img. A file that doesn't load gives way to the generic
  // picture, standing in the same place, and the img is hidden if that fails too.
  ui.show = function (img, picture) {
    var spare = picture.kind !== 'generic' && window.LauncherDevices.generic().picture.src;
    img.onerror = function () {
      if (!spare) { img.style.visibility = 'hidden'; return; }
      img.style.objectFit = 'contain';
      img.style.objectPosition = '50% 100%';
      img.src = spare;
      spare = null;
    };
    img.src = picture.src;
  };

  // An input's or device's picture, as large as fits in w by h.
  ui.picture = function (picture, w, h) {
    var img = ui.el('img', 'picture');
    var size = ui.fit(picture, Math.min(w, picture.w * ui.ZOOM), Math.min(h, picture.h * ui.ZOOM));
    img.alt = '';
    img.draggable = false;
    img.style.width = ui.px(size.w);
    img.style.height = ui.px(size.h);
    ui.show(img, picture);
    return img;
  };

  function path(d, vb, w, h) {
    var s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
    s.setAttribute('viewBox', vb);
    s.setAttribute('aria-hidden', 'true');
    s.style.width = ui.px(w);
    s.style.height = ui.px(h);
    p.setAttribute('d', d);
    s.appendChild(p);
    return { svg: s, path: p };
  }

  // A brand logo in the text colour around it, or null where there is none.
  ui.logo = function (logo, w, h) {
    if (!logo) return null;
    var size = ui.fit({ w: logo.viewBox[2], h: logo.viewBox[3] }, w, h);
    var p = path(logo.path, logo.viewBox.join(' '), size.w, size.h);
    p.svg.setAttribute('class', 'logo');
    p.path.setAttribute('fill', 'currentColor');
    return p.svg;
  };

  var ICONS = {
    tv: 'M7 3L12 8L17 3M3 8H21V20H3Z',
    apps: 'M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H20V20H14Z',
    home: 'M4 11L12 4L20 11V20H4Z',
    settings: 'M12 8.5A3.5 3.5 0 1 0 12 15.5A3.5 3.5 0 1 0 12 8.5ZM10.5 2H13.5L14 5L16.5 6.4L19.4 5.3L20.9 7.9L18.6 9.9V14.1L20.9 16.1L19.4 18.7L16.5 17.6L14 19L13.5 22H10.5L10 19L7.5 17.6L4.6 18.7L3.1 16.1L5.4 14.1V9.9L3.1 7.9L4.6 5.3L7.5 6.4L10 5Z'
  };

  // A line icon: tv, apps, home or settings.
  ui.icon = function (name, size) {
    var p = path(ICONS[name], '0 0 24 24', size, size);
    p.svg.setAttribute('class', 'icon');
    p.path.setAttribute('fill', 'none');
    p.path.setAttribute('stroke', 'currentColor');
    p.path.setAttribute('stroke-width', '1.9');
    p.path.setAttribute('stroke-linejoin', 'round');
    p.path.setAttribute('stroke-linecap', 'round');
    return p.svg;
  };

  // An app's own icon, or its first letter where the TV gives none.
  ui.appIcon = function (app, size) {
    var box = ui.el('span', 'app-icon');
    box.style.width = box.style.height = ui.px(size);
    box.style.lineHeight = ui.px(size);
    box.style.fontSize = ui.px(size * 0.5);
    // An emoji is two characters long.
    function letter() { ui.clear(box).textContent = /^(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[^])/.exec(app.title || '?')[0].toUpperCase(); }
    if (!app.icon) { letter(); return box; }
    var img = ui.el('img', '', null, box);
    img.alt = '';
    img.draggable = false;
    img.onerror = letter;
    img.src = app.icon;
    return box;
  };

  /*
   * Makes an element answer the Magic Remote, a mouse and touch: focus() as the
   * pointer moves onto it, ok() on a click, hold() on a long press.
   */
  var seenX = -1, seenY = -1;
  // One press at a time. What was pressed may be drawn again before it is let go.
  var timer = null;
  function stop() { clearTimeout(timer); timer = null; }
  document.addEventListener('mouseup', stop, true);
  document.addEventListener('touchend', stop, true);
  ui.pointer = function (e, on) {
    var held = false;
    e.addEventListener('mousemove', function (ev) {
      // Content sliding under a still pointer sends this too, and is not a move.
      if (ev.screenX === seenX && ev.screenY === seenY) return;
      seenX = ev.screenX; seenY = ev.screenY;
      if (on.focus) on.focus();
    });
    function press() {
      held = false;
      stop();
      if (on.hold) timer = setTimeout(function () { held = true; if (on.focus) on.focus(); on.hold(); }, 600);
    }
    e.addEventListener('mousedown', press);
    e.addEventListener('touchstart', press);
    e.addEventListener('mouseleave', stop);
    e.addEventListener('touchmove', stop);
    e.addEventListener('click', function () {
      stop();
      if (held) { held = false; return; }
      if (on.focus) on.focus();
      if (on.ok) on.ok();
    });
    return e;
  };
})();
