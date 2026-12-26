/*
 * One at a time: one input fills the screen in its brand's colour. Left and right
 * go through the inputs, whose logos are along the bottom beside a few apps.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, el = ui.el;
  var EDGE = 96, WIDTH = 1728, APPS = 5, APP = 76, APP_STEP = 90, FADE = 260;
  var PICTURE_W = 940, PICTURE_H = 660, MAX_ZOOM = 2;
  var NAME_SIZES = [124, 104, 88, 74, 62];
  var LIVE = { key: 'live-tv', live: true, name: 'Live TV', port: 'Antenna or cable', label: 'Antenna or cable',
    picture: { src: 'layouts/one-at-a-time/antenna.webp', w: 623, h: 631 }, device: { logo: null, accent: '#8a5a86' } };

  // ---- Colour: a background, a light glow and a dark shade from one brand colour,
  // each of a set brightness so white text and black devices both stand out.
  function light(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function hue(h, s, l) {
    function f(n) {
      var k = (n + h / 30) % 12;
      return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    }
    return [f(0), f(8), f(4)];
  }
  function shade(h, s, brightness) {
    var low = 0, high = 1, l = 0.5, c, i;
    for (i = 0; i < 12; i++) {
      l = (low + high) / 2;
      c = hue(h, s, l);
      if (0.2126 * light(c[0]) + 0.7152 * light(c[1]) + 0.0722 * light(c[2]) > brightness) high = l; else low = l;
    }
    return 'rgb(' + c.join(',') + ')';
  }
  function colours(accent) {
    var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent || '') || [0, '80', '80', '80'];
    var r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
    var max = Math.max(r, g, b), d = max - Math.min(r, g, b), sum = 2 * max - d, h = 214, s = 0.13;
    if (d > 24) {
      h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
      s = Math.min(0.74, d / (sum > 255 ? 510 - sum : sum));
    }
    return { base: shade(h, s, 0.15), glow: shade(h, s, 0.42), dark: shade(h, s, 0.05) };
  }

  Launcher.addLayout('one-at-a-time', function (root, api) {
    root.className += ' one-at-a-time';
    var scenes = el('div', 'scenes', null, root);
    api.clock(el('div', 'time', null, root));
    var strip = el('div', 'strip', null, root);
    var pillsBox = el('div', 'pills', null, strip);
    var appsBox = el('div', 'apps', null, root);
    var caption = el('div', 'caption', null, root);

    var state = null, items = [], pills = [], apps = [], shift = 0, stripWidth = 0;
    // Where focus is: zone is 'inputs' or 'apps'. An input is followed by its key.
    var zone = 'inputs', key = null, at = 0, app = 0;
    var scene = null, old = null, oldTimer = null, drawn = '';

    function open() {
      var item = items[at];
      if (item.live) api.openLiveTv(); else api.open(item);
    }
    function options() { if (!items[at].live) api.showOptions(items[at]); }

    // ---- The scene: everything about the input in focus
    function dropOld() {
      clearTimeout(oldTimer);
      if (old) scenes.removeChild(old);
      old = null;
    }

    function pointTo(e) {
      ui.pointer(e, { focus: function () { toInput(at); }, ok: open, hold: options });
    }

    // Long names get smaller type, and past that an ellipsis.
    function fitName(name, lines) {
      for (var i = 0; i < NAME_SIZES.length; i++) {
        name.style.fontSize = ui.px(NAME_SIZES[i]);
        if (name.scrollWidth <= name.clientWidth + 1 && name.scrollHeight <= name.clientWidth / 800 * NAME_SIZES[i] * lines + 2) return;
      }
      ui.toggle(name, 'cut', true);
    }

    function drawScene(item, colour) {
      var box = el('div', 'scene');
      var unknown = item.recognised === 'unknown';
      box.style.backgroundColor = colour.base;
      box.style.backgroundImage = 'radial-gradient(7.6rem 6.2rem at 13.3rem 4.7rem, ' + colour.glow + ' 0%, ' + colour.base + ' 72%, ' + colour.dark + ' 135%)';

      var logo = item.empty ? null : ui.logo(item.device.logo, 1250, 980);
      if (logo) {
        var mark = el('div', 'mark', null, box);
        mark.style.color = colour.dark;
        mark.appendChild(logo);
      }

      var picture = item.picture, most = /\.svg$/.test(picture.src) ? 9 : MAX_ZOOM;
      var shot = el('div', 'shot', null, box), stand = el('div', 'stand', null, shot);
      // Stand-in pictures have room round them, so a shadow would hang below.
      if (picture.kind !== 'generic') el('div', 'shadow', null, stand);
      var img = ui.picture(picture, Math.min(PICTURE_W, picture.w * most), Math.min(PICTURE_H, picture.h * most));
      // The owner's own pictures are often plain rectangles.
      if (!picture.kind && !item.live) img.className += ' own';
      // A picture that will not load takes its shadow with it.
      img.addEventListener('error', function () { stand.style.opacity = 0; });
      stand.appendChild(img);

      el('div', 'port', unknown || item.live ? item.port : item.label, box);
      var words = el('div', 'words', null, box);
      var name = el('div', 'name', null, words);
      // Lines break between words only, never inside one like DP-UB820.
      item.name.split(' ').forEach(function (word, i) {
        if (i) name.appendChild(document.createTextNode(' '));
        el('span', '', word, name);
      });
      if (unknown) {
        el('div', 'say', item.ask ? 'Something is plugged in here, but the launcher doesn’t know what it is.' : 'Hold OK to choose the device.', words);
        if (item.ask) el('div', 'choose', 'Choose the device', words).style.color = colour.dark;
      }
      pointTo(stand);
      pointTo(words);
      return { el: box, name: name, lines: unknown ? 2 : 3 };
    }

    function showScene(way) {
      var item = items[at];
      var now = item ? [item.key, item.name, item.label, item.ask, item.recognised, item.picture.src, item.device.accent, !!item.device.logo].join('\n') : 'none';
      if (now === drawn) return;
      drawn = now;
      dropOld();
      old = scene;
      if (!item) {
        scene = el('div', 'scene none', null, scenes);
        el('div', 'say', 'No inputs to show. Hidden ones are in Settings.', scene);
        return dropOld();
      }
      var next = drawScene(item, colours(item.device.accent));
      scene = next.el;
      if (way && old) scene.className += way > 0 ? ' from-right' : ' from-left';
      scenes.appendChild(scene);
      fitName(next.name, next.lines);
      if (!way || !old) return dropOld();
      // Read above, so the starting position is in place before it moves.
      scene.className = 'scene moving';
      oldTimer = setTimeout(dropOld, FADE + 60);
    }

    // The pictures either side, so they are there when wanted.
    var ahead = [];
    function preload() {
      ahead = [];
      for (var i = -1; i < 2; i += 2) {
        if (items.length < 2) return;
        var img = new Image();
        img.src = items[(at + i + items.length) % items.length].picture.src;
        ahead.push(img);
      }
    }

    // ---- Focus
    function show(way) {
      var i, item = items[at];
      showScene(way);
      for (i = 0; i < pills.length; i++) {
        ui.toggle(pills[i], 'on', i === at);
        pills[i].style.color = i === at ? colours(item.device.accent).dark : '';
      }
      for (i = 0; i < apps.length; i++) ui.toggle(apps[i].el, 'focus', zone === 'apps' && i === app);
      ui.toggle(root, 'in-apps', zone === 'apps');
      if (zone === 'apps') {
        caption.textContent = apps[app].name;
        caption.style.right = ui.px(EDGE + (apps.length - 1 - app) * APP_STEP + APP / 2 - 150);
      }
      keepInView();
    }

    // Slides the logos just enough to show the one in focus and a little beyond it.
    function keepInView() {
      var unit = root.offsetWidth / 1920, pill = pills[at];
      if (!pill || !unit) return;
      var left = pill.offsetLeft / unit, right = left + pill.offsetWidth / unit;
      var end = pills[pills.length - 1], all = (end.offsetLeft + end.offsetWidth) / unit;
      var most = Math.max(0, all - stripWidth);
      shift = Math.max(right + 90 - stripWidth, Math.min(shift, left - 90));
      shift = Math.max(0, Math.min(most, shift));
      pillsBox.style.transform = 'translateX(' + ui.px(-shift) + ')';
      ui.toggle(strip, 'more-left', shift > 1);
      ui.toggle(strip, 'more-right', shift < most - 1);
    }

    function toInput(i, way) {
      if (!items.length) return toApp(app);
      zone = 'inputs';
      if (i !== at && !way) way = i > at ? 1 : -1;
      at = i;
      key = items[at].key;
      show(way);
      preload();
    }
    function step(way) {
      if (items.length > 1) toInput((at + way + items.length) % items.length, way);
    }
    function toApp(i) {
      zone = 'apps';
      app = Math.max(0, Math.min(apps.length - 1, i));
      show();
    }

    // ---- The bottom row
    function drawPill(item, i) {
      var pill = el('div', 'pill', null, pillsBox);
      var logo = item.empty ? null : ui.logo(item.device.logo, 66, 46);
      if (logo) pill.appendChild(logo);
      else el('div', 'text', item.live ? 'TV' : (item.empty || item.recognised === 'unknown') && item.port || item.name, pill);
      ui.pointer(pill, { focus: function () { toInput(i); }, ok: open, hold: options });
      return pill;
    }

    function drawApp(name, icon, ok) {
      var i = apps.length, e = el('div', 'app', null, appsBox);
      e.appendChild(icon);
      ui.pointer(e, { focus: function () { toApp(i); }, ok: ok });
      apps.push({ el: e, name: name, ok: ok });
    }

    function update(next) {
      var first = !state, had = items.length, i;
      state = next;
      if (first) key = state.last;
      items = state.inputs.concat(state.liveTv ? [LIVE] : []);
      // The same input stays in focus though its place may have changed.
      i = Launcher.model.indexOf(items, key);
      at = i >= 0 ? i : Math.max(0, Math.min(items.length - 1, at));

      ui.clear(appsBox);
      apps = [];
      state.apps.slice(0, APPS).forEach(function (a) {
        drawApp(a.title, ui.appIcon(a, APP), function () { api.openApp(a); });
      });
      drawApp('All apps', ui.icon('apps', 40), api.showApps);
      drawApp('Settings', ui.icon('settings', 42), api.showSettings);

      stripWidth = WIDTH - (apps.length * APP_STEP - (APP_STEP - APP)) - 48;
      strip.style.width = ui.px(stripWidth);
      ui.clear(pillsBox);
      pills = items.map(drawPill);

      if (zone === 'inputs' || !had) toInput(at); else toApp(app);
    }

    function inputsKey(name) {
      if (name === 'left') step(-1);
      else if (name === 'right') step(1);
      else if (name === 'down') toApp(0);
      else if (name === 'ok') open();
      else if (name === 'hold') options();
    }

    function appsKey(name) {
      if (name === 'left') { if (app) toApp(app - 1); else toInput(at); }
      else if (name === 'right') toApp(app + 1);
      else if (name === 'up' || name === 'back') toInput(at);
      else if (name === 'ok') apps[app].ok();
    }

    // Names are measured, so again once the typeface is there.
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(function () { if (state) { drawn = ''; show(); } });
    }

    return {
      update: update,
      key: function (name) {
        if (!state) return;
        if (zone === 'apps') appsKey(name); else inputsKey(name);
      },
      // Home goes back to the last input opened.
      home: function () { app = 0; toInput(Math.max(0, Launcher.model.indexOf(items, state.last))); },
      covered: function (now) { if (now) dropOld(); },
      destroy: dropOld
    };
  });
})();
