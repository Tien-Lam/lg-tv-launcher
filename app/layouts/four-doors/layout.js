/*
 * Four doors: a door for each port. The one in focus stands open, the rest are
 * shut beside it. Devices sharing a port are chosen between inside its door.
 * Live TV, apps and settings are in a rail on the right.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, el = ui.el;
  var WIDTH = 1688, HEIGHT = 1080, APPS = 5, COLS = 3, GAP = 18;
  // How wide a shut door is, by how many doors there are. Past five they scroll.
  var SHUT = [0, 0, 420, 320, 246, 207], SHUT_MORE = 200, OPEN_LEAST = 860;
  // An HDMI socket, with the tongue cut out of it.
  var SOCKET = { path: 'M4 4H326V54L292 88H38L4 54ZM52 36V49H278V36Z', viewBox: [0, 0, 330, 92] };

  Launcher.addLayout('four-doors', function (root, api) {
    root.className += ' four-doors';
    var doorsBox = el('div', 'doors', null, root);
    var rail = el('div', 'rail', null, root);
    api.clock(el('div', 'time', null, rail));
    var liveBox = el('div', '', null, rail);
    var appsBox = el('div', '', null, rail);

    // doors: { inputs, first, el, open, hero, rows, picks }. order: every input, door by door.
    var state = null, doors = [], order = [], items = [];
    var shutWidth = 0, openWidth = WIDTH;
    // Where focus is: on an input, followed by its key, or in the rail.
    var railed = false, key = null, input = 0, item = 0, live = false;

    function doorOf(i) {
      for (var d = doors.length - 1; d > 0; d--) if (i >= doors[d].first) return d;
      return 0;
    }

    function portOf(view) { return view.port || view.name; }

    function nameOf(view) { return view.empty && view.name === view.port ? 'Nothing plugged in' : view.name; }

    function helpFor(view) {
      if (view.empty) return 'Connect a device' + (view.port ? ' to ' + view.port : '') + ' and it shows up here.';
      if (view.ask) return 'Press OK to choose what it is.';
      return view.recognised === 'unknown' ? 'Hold OK to choose what it is.' : '';
    }

    // ---- An open door
    function pickRows(door) { return Math.min(2, Math.ceil(door.inputs.length / COLS)); }
    function pickHeight(door) { return pickRows(door) === 1 ? 206 : 156; }

    function drawHero(door, view) {
      var shared = door.inputs.length > 1, rows = pickRows(door);
      var bottom = shared ? 80 + rows * (pickHeight(door) + GAP) : 60;
      var top = shared ? 150 : 180, height = shared ? HEIGHT - bottom - 74 - 40 - top : 600;
      var hero = ui.clear(door.hero);
      el('div', 'glow', null, hero).style.top = ui.px(top + height / 2);
      var logo = view.empty ? null : ui.logo(view.device.logo, 150, 100);
      if (logo) hero.appendChild(logo);
      el('div', 'port', portOf(view), hero);
      var shot = ui.place(el('div', 'shot', null, hero), { top: top, height: height });
      if (view.empty) {
        shot.appendChild(ui.logo(SOCKET, 500, 140));
      } else {
        var stand = el('div', 'stand', null, shot);
        el('div', 'shadow', null, stand);
        stand.appendChild(ui.picture(view.picture, openWidth - 180, height - 30));
      }
      var words = ui.place(el('div', 'words', null, hero), { bottom: bottom });
      door.name = ui.words(el('div', 'name', null, words), nameOf(view));
      if (!shared && helpFor(view)) el('div', 'help', helpFor(view), words);
    }

    function drawPicks(door) {
      var n = door.inputs.length, cols = Math.min(COLS, n), h = pickHeight(door), shown = pickRows(door);
      var w = (openWidth - 104 - GAP * (cols - 1)) / cols;
      var box = ui.place(el('div', 'picks', null, door.open), { height: shown * (h + GAP) - GAP + 24 });
      door.rows = el('div', 'rows', null, box);
      door.picks = door.inputs.map(function (view, i) {
        var pick = el('div', 'pick', null, door.rows);
        ui.place(pick, { left: (i % cols) * (w + GAP), top: Math.floor(i / cols) * (h + GAP), width: w, height: h });
        el('div', 'shot', null, pick).appendChild(ui.picture(view.picture, w - 60, h - 78));
        el('div', 'name', view.name, pick);
        return ui.pointer(pick, {
          focus: function () { toInput(door.first + i); },
          ok: function () { api.open(view); },
          hold: function () { api.showOptions(view); }
        });
      });
    }

    function openDoor(door, fade) {
      door.open = el('div', 'open' + (door.inputs.length > 1 ? ' shared' : ''), null, door.el);
      ui.place(door.open, { width: openWidth });
      door.hero = el('div', 'hero', null, door.open);
      if (door.inputs.length > 1) drawPicks(door);
      // Reading a size first makes the browser fade from the start.
      if (fade && door.open.offsetWidth) ui.toggle(door.open, 'in', true);
      else ui.toggle(door.open, 'in', true);
    }

    // Long names get smaller type, and past that an ellipsis.
    function fitName(door) {
      // One line above a door's own devices, otherwise two.
      var shared = door.inputs.length > 1;
      ui.fitName(door.name, shared ? [64, 54, 46] : [76, 64, 54], function (e) { return !shared && e.scrollHeight > e.clientHeight + 2; });
    }

    function shutDoor(door) {
      if (door.open) door.el.removeChild(door.open);
      door.open = door.hero = door.name = door.rows = door.picks = door.shown = door.fitted = null;
    }

    function show(fade) {
      var at = doorOf(input), i, d, door, view, fresh = false;
      // More doors than fit: keep the open one near the middle.
      var spare = openWidth + shutWidth * (doors.length - 1) - WIDTH;
      var scroll = Math.max(0, Math.min(spare, at * shutWidth - (WIDTH - openWidth) / 2));
      for (d = 0; d < doors.length; d++) {
        door = doors[d];
        door.el.style.transform = 'translateX(' + ui.px(d * shutWidth + (d > at ? openWidth - shutWidth : 0) - scroll) + ')';
        if (d !== at) { shutDoor(door); continue; }
        if (!door.open) openDoor(door, fade);
        view = order[input];
        if (door.shown !== view) { drawHero(door, view); door.shown = view; fresh = true; }
        if (!door.picks) continue;
        for (i = 0; i < door.picks.length; i++) {
          ui.toggle(door.picks[i], 'on', door.first + i === input);
          ui.toggle(door.picks[i], 'focus', door.first + i === input && !railed);
        }
        // Two rows fit: keep the chosen one among them.
        var row = Math.floor((input - door.first) / COLS), last = Math.ceil(door.picks.length / COLS) - 1;
        ui.slide(door.rows, 'translateY(' + ui.px(-Math.max(0, Math.min(row, last - 1)) * (pickHeight(door) + GAP)) + ')');
      }
      for (i = 0; i < items.length; i++) ui.toggle(items[i].el, 'focus', railed && i === item);
      ui.toggle(root, 'railed', railed);
      // Last, as it measures: a door measured before it is in place would slide there.
      if (fresh) fitName(doors[at]);
      if (fresh && doors[at].picks && !doors[at].fitted) {
        doors[at].fitted = true;
        doors[at].picks.forEach(function (pick, j) { ui.shorten(pick.lastChild, doors[at].inputs[j]); });
      }
    }

    // ---- Moving focus
    function toInput(i) {
      if (!order.length) return toRail(item);
      railed = false;
      input = Math.max(0, Math.min(order.length - 1, i));
      key = order[input].key;
      show(true);
    }
    function toRail(i) {
      railed = true;
      item = Math.max(0, Math.min(items.length - 1, i));
      show(true);
    }

    // ---- Drawing everything
    function drawDoor(door, d) {
      var views = door.inputs, view = views[0], shared = views.length > 1;
      door.el = ui.place(el('div', 'door tone' + Math.min(3, d), null, doorsBox), { width: openWidth });
      var shut = ui.place(el('div', 'shut' + (doors.length > 4 ? ' slim' : ''), null, door.el), { width: shutWidth });
      el('div', 'port', portOf(view), shut);
      var plate = el('div', 'plate' + (view.empty ? ' bare' : ''), null, shut);
      if (view.empty) plate.appendChild(ui.logo(SOCKET, shutWidth - 90, 80));
      else views.slice(0, 3).forEach(function (v) { plate.appendChild(ui.picture(v.picture, shutWidth - 60, shared ? 120 : 300)); });
      el('div', 'name', shared ? views.length + ' devices' : nameOf(view), shut);
      // A shared door only opens when pressed: its devices are pressed one by one.
      ui.pointer(door.el, {
        focus: function () { if (railed || doorOf(input) !== d) toInput(doorOf(input) === d ? input : door.first); },
        ok: function () { if (!shared) api.open(view); },
        hold: function () { if (!shared) api.showOptions(view); }
      });
    }

    function addItem(e, ok) {
      var i = items.length;
      ui.pointer(e, { focus: function () { toRail(i); }, ok: ok });
      items.push({ el: e, ok: ok });
    }
    function addTool(icon, name, ok) {
      var e = el('div', 'item small tool', null, appsBox);
      e.appendChild(ui.icon(icon, 46));
      el('span', 'tip', name, e);
      addItem(e, ok);
    }

    function update(next) {
      var first = !state, byPort = {}, i;
      state = next;
      if (first) key = state.last;

      doors = [];
      order = [];
      state.inputs.forEach(function (view) {
        var port = view.port || view.key;
        if (!byPort.hasOwnProperty(port)) { byPort[port] = { inputs: [] }; doors.push(byPort[port]); }
        byPort[port].inputs.push(view);
      });
      doors.forEach(function (door) { door.first = order.length; order = order.concat(door.inputs); });

      // The same input stays in focus though its place may have changed.
      i = Launcher.model.indexOf(order, key);
      if (i >= 0) input = i;
      input = Math.max(0, Math.min(order.length - 1, input));

      var n = doors.length;
      shutWidth = n < SHUT.length ? SHUT[n] : SHUT_MORE;
      openWidth = n < SHUT.length ? WIDTH - shutWidth * Math.max(0, n - 1) : OPEN_LEAST;
      ui.clear(doorsBox);
      doors.forEach(drawDoor);
      if (!n) el('div', 'none', 'No inputs to show. Hidden ones are in Settings.', doorsBox);

      ui.clear(liveBox);
      ui.clear(appsBox);
      items = [];
      // Live TV coming or going moves the others: focus moves with them.
      if (railed && !first && state.liveTv !== live) item = Math.max(0, item + (live ? -1 : 1));
      live = state.liveTv;
      if (state.liveTv) addItem(el('div', 'item live', 'Live TV', liveBox), api.openLiveTv);
      state.apps.slice(0, APPS).forEach(function (app) {
        var e = el('div', 'item small', null, appsBox);
        e.appendChild(ui.appIcon(app, 90));
        el('span', 'tip', app.title, e);
        addItem(e, function () { api.openApp(app); });
      });
      addTool('apps', 'All apps', api.showApps);
      addTool('settings', 'Settings', api.showSettings);

      item = Math.min(items.length - 1, item);
      if (!n) railed = true;
      if (!railed) key = order[input].key;
      show(false);
    }

    function inputKey(name) {
      var door = doors[doorOf(input)], at = input - door.first, count = door.inputs.length;
      if (name === 'left') { if (input) toInput(input - 1); else toRail(item); }
      else if (name === 'right') { if (input < order.length - 1) toInput(input + 1); else toRail(item); }
      else if (name === 'up') { if (at >= COLS) toInput(input - COLS); }
      else if (name === 'down') {
        if (Math.floor(at / COLS) < Math.floor((count - 1) / COLS)) toInput(door.first + Math.min(count - 1, at + COLS));
      }
      else if (name === 'ok') api.open(order[input]);
      else if (name === 'hold') api.showOptions(order[input]);
    }

    function railKey(name) {
      if (name === 'up') toRail((item || items.length) - 1); // Round to Settings, the last
      else if (name === 'down') toRail((item + 1) % items.length);
      else if (name === 'left' || name === 'back') toInput(input);
      else if (name === 'ok' || name === 'hold') items[item].ok();
    }

    return {
      update: update,
      key: function (name) {
        if (!state) return;
        if (railed) railKey(name); else inputKey(name);
      },
      // The wheel goes through the doors and on down the rail.
      wheel: function (by) {
        if (!state) return;
        var i = (railed ? order.length + item : input) + by;
        if (i >= order.length) toRail(i - order.length); else toInput(i);
      },
      // What to move an input past: the next in its door, then the next door.
      beside: function (input, by) {
        var i = Launcher.model.indexOf(order, input.key), d = doorOf(i), door = doors[d];
        if (i < 0) return null;
        var next = door.inputs[i - door.first + by];
        if (next) return next;
        // A door stands where its first device is, so the last of several can't take it along.
        if (by > 0 && door.inputs.length > 1) return input;
        return doors[d + by] ? doors[d + by].inputs[0] : input;
      },
      // Home goes back to the last input opened.
      home: function () { item = 0; toInput(Math.max(0, Launcher.model.indexOf(order, state.last))); }
    };
  });
})();
