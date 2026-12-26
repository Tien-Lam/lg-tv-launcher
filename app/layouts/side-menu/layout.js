/*
 * Side menu: inputs in a grid, a row of apps under them, and everything else in
 * a menu that opens to the left.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, el = ui.el;
  var WIDTH = 1660, HEIGHT = 810, GAP = 26, APPS = 5, APP_STEP = 337.2;

  Launcher.addLayout('side-menu', function (root, api) {
    root.className += ' side-menu';
    var inputsBox = el('div', 'inputs', null, root);
    var rows = el('div', 'rows', null, inputsBox);
    var above = el('div', 'more above', null, root), below = el('div', 'more below', null, root);
    var appsBox = el('div', 'apps', null, root);
    el('div', 'shade', null, root);
    var menu = el('div', 'menu', null, root);
    api.clock(el('div', 'time', null, menu));
    var itemsBox = el('div', '', null, menu);

    // names: how each tile's name is written, { e, full, short, long: too long for one line }.
    var state = null, tiles = [], names = [], apps = [], items = [], cols = 3, rowStep = 0;
    // Where focus is: zone is 'inputs', 'apps' or 'menu'. An input is followed by its key.
    var zone = 'inputs', key = null, input = 0, app = 0, item = 0, live = false, top = 0;

    function count() { return state.inputs.length; }

    // One line, or the whole name over two in focus.
    function writeName(name, focused) {
      if (name.focused === focused) return;
      name.focused = focused;
      if (!focused) { name.e.textContent = name.short; return; }
      ui.toggle(name.e, 'loose', false);
      ui.words(name.e, name.full);
      ui.toggle(name.e, 'loose', name.e.scrollWidth > name.e.clientWidth); // A word wider than the tile may break.
    }
    function fitName(tile, i) {
      var e = tile.querySelector('.name'), view = state.inputs[i], name = { e: e, full: view.name };
      // Measured on one line, also in focus.
      e.style.display = 'block';
      e.style.whiteSpace = 'nowrap';
      name.long = e.scrollWidth > e.clientWidth;
      ui.shorten(e, view);
      name.short = e.textContent;
      e.style.display = e.style.whiteSpace = '';
      if (name.long) writeName(name, zone === 'inputs' && i === input);
      return name;
    }

    function show() {
      var i;
      for (i = 0; i < tiles.length; i++) {
        ui.toggle(tiles[i], 'focus', zone === 'inputs' && i === input);
        if (names[i] && names[i].long) writeName(names[i], zone === 'inputs' && i === input);
      }
      for (i = 0; i < apps.length; i++) ui.toggle(apps[i], 'focus', zone === 'apps' && i === app);
      for (i = 0; i < items.length; i++) ui.toggle(items[i].el, 'focus', zone === 'menu' && i === item);
      ui.toggle(root, 'open', zone === 'menu');
      // Two rows fit: keep the focused one among them.
      var lines = Math.ceil(count() / cols);
      top = ui.inSight(top, Math.floor(input / cols), 2, lines);
      ui.toggle(above, 'on', top > 0);
      ui.toggle(below, 'on', top < lines - 2);
      ui.slide(rows, 'translateY(' + ui.px(-top * rowStep) + ')');
    }

    function toInput(i) {
      if (!count()) { zone = apps.length ? 'apps' : 'menu'; return show(); }
      zone = 'inputs';
      input = Math.max(0, Math.min(count() - 1, i));
      key = state.inputs[input].key;
      show();
    }
    function toApp(i) {
      if (!apps.length) return;
      zone = 'apps';
      app = Math.max(0, Math.min(apps.length - 1, i));
      show();
    }
    function toMenu(i) { zone = 'menu'; item = Math.max(0, Math.min(items.length - 1, i)); show(); }

    ui.pointer(above, { ok: function () { toInput((top - 1) * cols); } });
    ui.pointer(below, { ok: function () { toInput((top + 2) * cols); } });

    function drawTile(view, i, w, h) {
      var tile = el('div', 'tile' + (view.empty ? ' empty' : ''), null, rows);
      ui.place(tile, { left: (i % cols) * (w + GAP), top: Math.floor(i / cols) * (h + GAP), width: w, height: h });
      el('div', 'shot', null, tile).appendChild(ui.picture(view.picture, w * 0.8, h - 176));
      var words = el('div', 'words', null, tile);
      var logo = view.empty ? null : ui.logo(view.device.logo, 84, 58);
      if (logo) words.appendChild(logo);
      var text = el('div', 'text', null, words);
      el('div', 'name', view.name, text);
      el('div', 'port', view.label, text);
      ui.pointer(tile, {
        focus: function () { toInput(i); },
        ok: function () { api.open(state.inputs[i]); },
        hold: function () { api.showOptions(state.inputs[i]); }
      });
      return tile;
    }

    function drawApp(a, i) {
      var tile = el('div', 'app', null, appsBox);
      tile.style.left = ui.px(196 + i * APP_STEP);
      tile.appendChild(ui.appIcon(a, 64));
      el('div', 'title', a.title, tile);
      ui.pointer(tile, { focus: function () { toApp(i); }, ok: function () { api.openApp(state.apps[i]); } });
      return tile;
    }

    function drawItem(icon, name, ok) {
      var i = items.length, e = el('div', 'item', null, itemsBox);
      e.appendChild(ui.icon(icon, 46));
      el('span', '', name, e);
      ui.pointer(e, { focus: function () { toMenu(i); }, ok: ok });
      items.push({ el: e, ok: ok });
    }

    function update(next) {
      var first = !state, i;
      state = next;
      if (first) key = state.last;
      // The same input stays focused though its place may have changed.
      i = Launcher.model.indexOf(state.inputs, key);
      if (i >= 0) input = i;
      input = Math.max(0, Math.min(count() - 1, input));

      var n = count(), lines;
      cols = n < 2 ? 1 : n === 2 || n === 4 ? 2 : 3;
      lines = Math.max(1, Math.ceil(n / cols));
      var h = lines === 1 ? HEIGHT : (HEIGHT - GAP) / 2, w = (WIDTH - GAP * (cols - 1)) / cols;
      rowStep = h + GAP;
      ui.clear(rows);
      names = [];
      tiles = state.inputs.map(function (view, j) { return drawTile(view, j, w, h); });
      if (!n) el('div', 'none', 'No inputs to show. Hidden ones are in Settings.', rows);

      ui.clear(appsBox);
      apps = state.apps.slice(0, APPS).map(drawApp);

      ui.clear(itemsBox);
      items = [];
      // Live TV coming or going moves the others: focus moves with them.
      if (zone === 'menu' && !first && state.liveTv !== live) item = Math.max(0, item + (live ? -1 : 1));
      live = state.liveTv;
      if (state.liveTv) drawItem('tv', 'Live TV', api.openLiveTv);
      drawItem('apps', 'Apps', api.showApps);
      drawItem('home', 'LG Home', api.lgHome);
      drawItem('settings', 'Settings', api.showSettings);

      if (zone === 'inputs') toInput(input); else if (zone === 'apps' && apps.length) toApp(app); else toMenu(item);
      // Last, as it measures: a tile measured before it is in focus would fade in again.
      names = tiles.map(fitName);
    }

    function inputsKey(name) {
      var col = input % cols, n = count();
      if (name === 'left') { if (col) toInput(input - 1); else toMenu(item); }
      else if (name === 'right') { if (col < cols - 1 && input < n - 1) toInput(input + 1); }
      else if (name === 'up') { if (input >= cols) toInput(input - cols); }
      else if (name === 'down') {
        if (Math.floor(input / cols) < Math.floor((n - 1) / cols)) toInput(input + cols);
        else toApp(Math.floor((col + 0.5) * APPS / cols));
      }
      else if (name === 'ok') api.open(state.inputs[input]);
      else if (name === 'hold') api.showOptions(state.inputs[input]);
    }

    function appsKey(name) {
      if (name === 'left') { if (app) toApp(app - 1); else toMenu(item); }
      else if (name === 'right') toApp(app + 1);
      else if (name === 'up') {
        var lastRow = Math.floor((count() - 1) / cols) * cols;
        toInput(lastRow + Math.floor((app + 0.5) * cols / APPS));
      }
      else if (name === 'ok' || name === 'hold') api.openApp(state.apps[app]);
      else if (name === 'back') toInput(input);
    }

    function menuKey(name) {
      if (name === 'up') toMenu(item - 1);
      else if (name === 'down') toMenu(item + 1);
      else if (name === 'right' || name === 'back') toInput(input);
      else if (name === 'ok' || name === 'hold') items[item].ok();
    }

    return {
      update: update,
      key: function (name) {
        if (!state) return;
        if (zone === 'menu') menuKey(name); else if (zone === 'apps') appsKey(name); else inputsKey(name);
      },
      // The wheel goes through the inputs and on to the apps, or through the menu.
      wheel: function (by) {
        if (!state) return;
        if (zone === 'menu') return toMenu(item + by);
        var i = (zone === 'apps' ? count() + app : input) + by;
        if (i >= count() && apps.length) toApp(i - count()); else toInput(i);
      },
      // Home goes back to the last input opened.
      home: function () { item = 0; toInput(Math.max(0, Launcher.model.indexOf(state.inputs, state.last))); }
    };
  });
})();
