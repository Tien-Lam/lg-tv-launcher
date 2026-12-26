/*
 * The shelf: devices stand on two shelves at roughly their real sizes, with the
 * apps as a row of spines beside them. The light on the wall follows focus.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, el = ui.el;

  // Where things can stand: a shelf's surface, its ends, and the room above it.
  var SHELVES = [
    { left: 748, right: 1824, y: 618, h: 500 },
    { left: 96, right: 1824, y: 956, h: 262 }
  ];
  var CM = 13;               // design pixels to a centimetre
  var LABEL = 190;           // room for a name under each device, where there is enough
  var GAP = 24, WIDEST_GAP = 150;
  var APPS = 5, SPINE = 80, SPINE_STEP = 87, SPINE_X = 96, SPINE_Y = 547;

  // The longest side in centimetres, for a device whose size is not known.
  // Soundbars are shorter than in life: a real one would fill the shelf.
  var TYPICAL = { consoles: 30, streaming: 15, 'tv-boxes': 26, computers: 36, handhelds: 28, discs: 43, sound: 48,
    receivers: 43, retro: 22, phones: 15, cameras: 14, adapters: 13, other: 16 };
  var UNKNOWN = 22, EMPTY = 12, SMALLEST = 9;
  var LEAST = { streaming: 15 }; // Their pictures often have the remote in them too.

  function sum(list) { return list.reduce(function (n, thing) { return n + thing.slot; }, 0); }

  // A thing's size in design pixels. Only the longest sides are matched, as a
  // picture seen from an angle shows more than the front that size measures.
  function measure(input) {
    var p = input.picture, size = input.device.size;
    var cm = input.empty ? EMPTY : size ? Math.max(size.w, size.h) : TYPICAL[input.device.category] || UNKNOWN;
    var longest = Math.max(p.w, p.h);
    // A tall device beside its controller is still as high as it is tall.
    if (size && !input.empty && size.h > size.w && p.w < p.h * 1.5) longest = p.h;
    var r = Math.max(cm, !input.empty && LEAST[input.device.category] || SMALLEST) * CM / longest;
    r = Math.min(r, ui.ZOOM);
    // Soundbars fit on either shelf, even with the tall speaker some come with.
    var most = SHELVES[input.device.category === 'sound' ? 1 : 0].h;
    return ui.fit(p, Math.min(p.w * r, 620), Math.min(p.h * r, most));
  }

  /*
   * Shares things out between the shelves. Tall ones only fit on the upper one.
   * The first of the others join them until both are about equally full. Each
   * shelf keeps the owner's order.
   */
  function share(things, scale) {
    var label = scale > 0.55 ? LABEL : LABEL * scale / 0.55;
    var rows = [[], []], widths = SHELVES.map(function (s) { return s.right - s.left; });
    things.forEach(function (t) {
      t.w = t.full.w * scale;
      t.h = t.full.h * scale;
      t.slot = Math.max(t.w, label) + GAP;
      t.row = t.h > SHELVES[1].h || t.live ? 0 : 1;
    });
    function onRow(r) { return things.filter(function (t) { return t.row === r; }); }
    things.forEach(function (t) {
      if (t.row === 0) return;
      var upper = (sum(onRow(0)) + t.slot) / widths[0], lower = (sum(onRow(1)) - t.slot) / widths[1];
      if (upper <= 1 && upper <= lower + 0.3) t.row = 0;
    });
    rows = [onRow(0), onRow(1)];
    rows.fits = sum(rows[0]) <= widths[0] + GAP && sum(rows[1]) <= widths[1] + GAP;
    return rows;
  }

  function arrange(things) {
    var scale = 1, rows = share(things, scale);
    while (!rows.fits && scale > 0.2) { scale *= 0.94; rows = share(things, scale); }
    rows.forEach(function (row, r) {
      var shelf = SHELVES[r], width = shelf.right - shelf.left;
      var spare = Math.max(0, width - sum(row) + GAP);
      var gap = Math.min(WIDEST_GAP, row.length > 1 ? spare / (row.length - 1) : 0);
      var x = shelf.left + (width - (sum(row) - GAP + gap * (row.length - 1))) / 2;
      row.forEach(function (t) {
        t.x = x + (t.slot - GAP) / 2;
        t.y = shelf.y;
        t.room = t.slot + gap - 8;
        x += t.slot + gap;
      });
    });
    return rows;
  }

  // Colours a spine like the edge of its icon, so the icon does not look stuck on.
  function tint(spine, img) {
    function read() {
      try {
        var c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = c.height = 32;
        g.drawImage(img, 0, 0, 32, 32);
        var p = g.getImageData(1, 16, 1, 1).data;
        if (p[3] > 250) spine.style.background = 'rgb(' + p[0] + ',' + p[1] + ',' + p[2] + ')';
      } catch (e) { /* an icon that may not be read keeps the plain spine */ }
    }
    if (img.complete && img.naturalWidth) read(); else img.addEventListener('load', read);
  }

  Launcher.addLayout('shelf', function (root, api) {
    root.className += ' shelf';
    var light = el('div', 'light', null, root);
    el('div', 'board upper', null, root);
    el('div', 'under', null, root);
    el('div', 'board lower', null, root);
    var about = el('div', 'about', null, root);
    api.clock(el('div', 'time', null, root));
    var spinesBox = el('div', '', null, root), thingsBox = el('div', '', null, root);

    var state = null, things = [], rows = [[], []], spines = [];
    // Focus is on a thing, by its key, or on a spine while `inApps`.
    var inApps = false, lit = false, key = null, at = 0, spine = 0;
    var LIVE = 'live tv';

    function indexOf(k) { return Launcher.model.indexOf(things, k); }

    // ---- Drawing focus
    function heading(logo, title, where) {
      ui.clear(about);
      var mark = ui.logo(logo, 230, 84);
      if (mark) about.appendChild(mark);
      // Two lines at the largest size, three at the smallest.
      ui.fitName(ui.words(el('div', 'title', null, about), title), [82, 70, 60, 50], function (e) { return e.scrollHeight > e.clientHeight + 2; });
      if (where) el('div', 'where', where, about);
    }

    function show() {
      var i, name, t = things[at], x = SPINE_X + spine * SPINE_STEP + SPINE / 2, y = SPINE_Y;
      for (i = 0; i < things.length; i++) {
        var on = !inApps && i === at;
        ui.toggle(things[i].el, 'focus', on);
        ui.toggle(things[i].tag, 'focus', on);
        // A focused name may be as wide as it likes, short of the screen's edges.
        name = on ? things[i].name : things[i].shortName;
        if (things[i].tag.textContent !== name) things[i].tag.textContent = name;
        things[i].tag.style.maxWidth = ui.px(on ? 2 * Math.min(things[i].x - 24, 1896 - things[i].x) : things[i].room);
      }
      for (i = 0; i < spines.length; i++) ui.toggle(spines[i].el, 'focus', inApps && i === spine);
      if (inApps) heading(null, spines[spine].name, '');
      else {
        x = t.x;
        y = t.y - t.h / 2;
        heading(t.logo, t.name, t.label);
      }
      light.style.transition = lit ? '' : 'none';
      lit = true;
      light.style.webkitTransform = light.style.transform = 'translate(' + ui.px(x) + ',' + ui.px(y) + ')';
    }

    function toThing(i) {
      if (!things.length) return toSpine(spine);
      inApps = false;
      at = Math.max(0, Math.min(things.length - 1, i));
      key = things[at].key;
      show();
    }
    function toSpine(i) {
      inApps = true;
      spine = Math.max(0, Math.min(spines.length - 1, i));
      show();
    }

    // ---- Drawing what there is
    function drawThing(t) {
      t.el = el('div', 'thing' + (t.empty ? ' empty' : ''), null, thingsBox);
      ui.place(t.el, { left: t.x - t.w / 2, top: t.y - t.h, width: t.w, height: t.h });
      el('div', 'shadow', null, t.el);
      t.el.appendChild(ui.picture(t.picture, t.w, t.h));
      t.tag = el('div', 'tag', t.name, thingsBox);
      ui.place(t.tag, { left: t.x, top: t.y + 8, maxWidth: t.room });
      ui.shorten(t.tag, t);
      t.shortName = t.tag.textContent;
      var on = { focus: function () { toThing(indexOf(t.key)); }, ok: t.ok, hold: t.hold };
      ui.pointer(t.el, on);
      ui.pointer(t.tag, on);
    }

    function drawSpine(name, icon, ok, more) {
      var i = spines.length, e = el('div', 'spine' + (more ? ' more' : ''), null, spinesBox);
      e.style.left = ui.px(SPINE_X + i * SPINE_STEP);
      e.appendChild(icon);
      var img = !more && icon.querySelector('img');
      if (img) tint(e, img);
      ui.pointer(e, { focus: function () { toSpine(i); }, ok: ok });
      spines.push({ el: e, name: name, ok: ok });
    }

    function update(next) {
      if (!state) key = next.last;
      state = next;
      things = state.inputs.map(function (input) {
        return { key: input.key, name: input.name, label: input.label, device: input.device, logo: input.empty ? null : input.device.logo, empty: input.empty,
          picture: input.picture, full: measure(input),
          ok: function () { api.open(input); }, hold: function () { api.showOptions(input); } };
      });
      if (state.liveTv) {
        things.push({ key: LIVE, live: true, name: 'Live TV', label: 'Antenna or cable', logo: null, empty: false,
          picture: { src: 'layouts/shelf/antenna.svg', w: 298, h: 280, kind: 'generic' }, full: { w: 230, h: 216 }, ok: api.openLiveTv });
      }
      rows = arrange(things);
      ui.clear(thingsBox);
      things.forEach(drawThing);
      if (!state.inputs.length) el('div', 'none', 'No inputs to show. Hidden ones are in Settings.', thingsBox);

      ui.clear(spinesBox);
      spines = [];
      state.apps.slice(0, APPS).forEach(function (app) {
        drawSpine(app.title, ui.appIcon(app, 72), function () { api.openApp(app); });
      });
      drawSpine('All apps', ui.icon('apps', 42), api.showApps, true);
      drawSpine('Settings', ui.icon('settings', 42), api.showSettings, true);

      // The same thing stays focused though its place may have changed.
      var i = indexOf(key);
      if (inApps) toSpine(spine); else toThing(i < 0 ? at : i);
    }

    // ---- Keys
    function nearest(row, x) {
      return row.reduce(function (best, t) { return !best || Math.abs(t.x - x) < Math.abs(best.x - x) ? t : best; }, null);
    }
    function go(t) { if (t) toThing(things.indexOf(t)); }

    function thingKey(name) {
      var t = things[at], row = rows[t.row], i = row.indexOf(t);
      if (name === 'left') { if (i) go(row[i - 1]); else if (t.row === 0) toSpine(spines.length - 1); }
      else if (name === 'right') go(row[i + 1]);
      else if (name === 'down') { if (t.row === 0) go(nearest(rows[1], t.x)); }
      else if (name === 'up') {
        if (t.row === 0) return;
        // The spines stand over the left of the lower shelf.
        if (t.x < 720 || !rows[0].length) toSpine(Math.round((t.x - SPINE_X - SPINE / 2) / SPINE_STEP));
        else go(nearest(rows[0], t.x));
      }
      else if (name === 'ok') t.ok();
      else if (name === 'hold') (t.hold || t.ok)();
    }

    function spineKey(name) {
      if (name === 'left') toSpine(spine - 1);
      else if (name === 'right') { if (spine < spines.length - 1) toSpine(spine + 1); else go(rows[0][0] || rows[1][0]); }
      else if (name === 'down') go(nearest(rows[1], SPINE_X + spine * SPINE_STEP));
      else if (name === 'ok' || name === 'hold') spines[spine].ok();
      else if (name === 'back') toThing(at);
    }

    return {
      update: update,
      key: function (name) {
        if (!state) return;
        if (inApps) spineKey(name); else thingKey(name);
      },
      // The wheel goes along the upper shelf, the lower one, then the apps.
      wheel: function (by) {
        if (!state) return;
        var all = rows[0].concat(rows[1]), i = (inApps ? all.length + spine : all.indexOf(things[at])) + by;
        if (i >= all.length) toSpine(i - all.length); else go(all[Math.max(0, i)]);
      },
      // The owner's order runs over both shelves, so past the first one that gives it another place.
      beside: function (input, by) {
        var from = indexOf(input.key), i, order;
        function place(list) {
          var copies = list.map(function (t) { return { key: t.key, full: t.full, live: t.live }; });
          var moved = copies[list.indexOf(things[from])], row = arrange(copies)[moved.row];
          return moved.row + ':' + row.indexOf(moved);
        }
        for (i = from + by; from >= 0 && things[i] && !things[i].live; i += by) {
          order = things.slice();
          order.splice(i, 0, order.splice(from, 1)[0]);
          if (place(order) !== place(things)) return things[i];
        }
        return input;
      },
      // Home goes back to the last input opened.
      home: function () { if (state) { spine = 0; toThing(Math.max(0, indexOf(state.last))); } }
    };
  });
})();
