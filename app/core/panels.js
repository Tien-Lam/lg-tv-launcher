/* The screens every layout shares: options, the device picker, all apps and settings. */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, el = ui.el, tv = Launcher.tv, model = Launcher.model;
  var EDGE = 20; // room round a scrolling box for the focus ring

  function say(text, ms) { Launcher.api.say(text, ms); }
  // For what is saved or changed: says so when it did not work.
  function told(text) {
    return function (err) {
      if (err) say('That could not be saved. ' + err.message, 5000);
      else if (text) say(text);
    };
  }

  function screen(cls) { return el('div', 'panel screen ' + cls); }
  function box(parent, left, top, width, height) {
    return ui.place(el('div', 'grid-box', null, parent), { left: left - EDGE, top: top - EDGE, width: width + EDGE * 2, height: height + EDGE * 2 });
  }
  /*
   * The same input after the state has changed, or null when it is gone. A device
   * may name itself while a screen about it is open: then it is the one on its port,
   * unless others were there too.
   */
  function again(input) {
    var s = tv.state, all = s.inputs.concat(s.hiddenInputs), at = model.indexOf(all, input.key);
    if (at >= 0) return all[at];
    var there = all.filter(function (i) { return !input.shared && input.portNumber && i.portNumber === input.portNumber && !i.empty; });
    return there.length === 1 ? there[0] : null;
  }
  // For a screen about one input, which closes when that is gone: gives it as it is now.
  function follow(panel, input) {
    var now = again(input);
    if (now && (input.empty || !now.empty)) return now;
    Launcher.closePanel(panel);
    say(input.name + ' is no longer there');
    return input;
  }

  function row(text, ok, note, id) {
    return { id: id, ok: ok, draw: function (e) {
      el('span', 'row-text', text, e);
      if (note) el('span', 'row-note', note, e);
    } };
  }
  function column(list, width, height, gap) {
    return ui.gridRows(list, { cols: 1, top: EDGE, left: EDGE, width: width, height: height, gap: gap, gapX: 0, cell: function (x) { x.cls = 'row'; return x; } });
  }

  /*
   * A list on the left and what it opens on the right. key(name, open) passes a
   * key on, and open(row) shows the row it went to in the list.
   */
  function panes(root, side, sideHeight, main, mainHeight) {
    var two = {}, inMain = false;
    side.className += ' side';
    two.focusMain = function (now) {
      if (now === inMain || now && two.main.empty()) return;
      inMain = now;
      two.side.active(!now);
      two.main.active(now);
      ui.toggle(root, 'in-main', now);
    };
    two.side = ui.grid(side, sideHeight + EDGE * 2, {
      focus: function () { two.focusMain(false); },
      leave: function (name) { if (name === 'right') { two.focusMain(true); return true; } return name !== 'back'; }
    });
    two.main = ui.grid(main, mainHeight + EDGE * 2, {
      focus: function () { two.focusMain(true); },
      leave: function (name) { if (name === 'left' || name === 'back') two.focusMain(false); return true; }
    });
    two.main.active(false);
    two.key = function (name, open) {
      if (inMain) return two.main.key(name);
      if (name === 'right') open(two.side.row()); // The pointer may have gone to another without opening it.
      var used = two.side.key(name);
      if (name === 'up' || name === 'down') open(two.side.row());
      return used;
    };
    return two;
  }

  // ---- Options for one input, over the layout. still leaves out Move, for where its place does not show.
  function options(input, still) {
    var root = el('div', 'panel options'), panel = { el: root };
    el('div', 'veil', null, root).addEventListener('click', function () { Launcher.closePanel(panel); });
    var card = el('div', 'card', null, root);
    card.setAttribute('role', 'dialog');
    var title = el('div', 'title', input.name, card);
    var body = el('div', 'body', null, card);
    var mode = null;

    function rows(list) {
      ui.clear(body);
      body.style.height = ui.px(list.length * 84 + EDGE * 2);
      var grid = ui.grid(body, list.length * 84 + EDGE * 2);
      grid.set(column(list, 544, 84, 0));
      mode = { key: grid.key };
    }

    function main() {
      title.textContent = input.name;
      var list = [];
      if (!input.empty) list.push(row('Switch to it', function () { Launcher.closePanel(panel); Launcher.api.switchTo(input); }));
      if (!input.empty) list.push(row('Change device or picture', function () { Launcher.closePanel(panel); Launcher.api.chooseDevice(input); }));
      list.push(row('Rename', rename));
      if (!input.hidden && !still) list.push(row('Move', move));
      list.push(input.hidden ? row('Show', function () { hide(false); }) : row('Hide', function () { hide(true); }));
      rows(list);
    }

    function hide(hidden) {
      var waiting = true;
      Launcher.closePanel(panel);
      Launcher.api.sayLate((hidden ? 'Hiding ' : 'Showing ') + input.name + '…', function () { return waiting; });
      tv.setHidden('input', input, hidden, function (err, fresh) {
        waiting = false;
        var now = again(input);
        // The dashboard can hide every input, or every empty one, which showing one does not undo.
        if (fresh && !hidden && now && now.hidden) return say(input.name + ' stays hidden, because the Glasshouse dashboard hides it', 5000);
        told(hidden ? input.name + ' is hidden. Settings can show it again.' : input.name + ' is shown again')(err);
      });
    }

    // The layout behind moves the input as the arrows are pressed.
    function move() {
      ui.clear(body);
      body.style.height = 'auto';
      ui.toggle(root, 'moving', true);
      panel.close = function () { Launcher.moving(false); };
      Launcher.moving(true);
      el('div', 'text', 'Left or right moves it. Press OK when done.', body);
      var place = el('div', 'text', null, body);
      function update() {
        var all = tv.state.inputs, at = model.indexOf(all, input.key);
        place.textContent = at < 0 ? '' : 'Place ' + (at + 1) + ' of ' + all.length;
      }
      update();
      mode = { update: update, key: function (name) {
        if (name === 'ok' || name === 'hold') Launcher.closePanel(panel);
        var by = name === 'left' || name === 'up' ? -1 : name === 'right' || name === 'down' ? 1 : 0;
        if (!by) return name !== 'back';
        tv.move(input, by, function (err) { if (err) told()(err); }, Launcher.beside(input, by));
        return true;
      } };
    }

    function rename() {
      var known = !!(tv.choice(input).name);
      ui.clear(body);
      var field = el('input', 'field', null, body);
      field.type = 'text';
      field.maxLength = 40;
      field.value = input.name;
      field.setAttribute('aria-label', 'Name');
      var below = el('div', 'body', null, body), list = [row('Save', save)];
      if (known) list.push(row('Go back to its own name', function () { done(null); }));
      body.style.height = 'auto';
      below.style.height = ui.px(list.length * 84 + EDGE * 2);
      var grid = ui.grid(below, list.length * 84 + EDGE * 2, { leave: function (name) { if (name === 'up') { field.focus(); return true; } } });
      grid.set(column(list, 544, 84, 0));
      function done(name) {
        tv.setChoice(input, { name: name }, told(name ? 'Renamed to ' + name : 'Its own name is back'));
        Launcher.closePanel(panel);
      }
      function save() {
        var name = field.value.replace(/^\s+|\s+$/g, '');
        if (!name) { say('Type a name first'); field.focus(); return; }
        if (name === input.name) { Launcher.closePanel(panel); return; }
        done(name);
      }
      field.addEventListener('keydown', function (e) {
        if (e.keyCode !== 13) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return; // Still held from opening this.
        field.blur();
        save();
      });
      field.addEventListener('focus', function () { grid.active(false); });
      field.addEventListener('blur', function () { grid.active(true); });
      mode = { key: grid.key };
      field.focus();
      field.select();
    }

    panel.key = function (name) { return mode.key(name); };
    panel.update = function () {
      input = follow(panel, input);
      title.textContent = input.name;
      if (mode.update) mode.update();
    };
    main();
    Launcher.openPanel(panel);
  }

  // ---- Choosing the device behind an input
  function picker(input) {
    var root = screen('picker'), panel = { el: root }, devices = window.LauncherDevices;
    var where = input.port && input.portNumber ? 'into ' + input.port : 'in here';
    el('h1', '', input.recognised === 'unknown' ? 'What’s plugged ' + where + '?' : 'Which device is ' + input.name + '?', root);
    var LIST = 780, SIDE = 757; // Half a row shows that the list goes on.
    var side = box(root, 76, 200, 480, SIDE), main = box(root, 650, 200, 1174, LIST);
    var shown = -1;

    // What is not a list of devices comes before the lists, which run on past the screen.
    var groups = [{ name: 'Most likely', list: devices.suggest(input.title) }], unknown = input.recognised === 'unknown', chosen = tv.choice(input).device;
    groups.push({ name: 'My own picture', special: ownPicture });
    if (unknown) groups.push({ name: 'Just switch to it', special: notListed });
    else if (chosen) groups.push({ name: 'Forget my choice', special: notListed });
    devices.categories().forEach(function (c) { groups.push({ name: c.name, category: c.id }); });
    if (!unknown && !chosen) groups.push({ name: 'Not listed', special: notListed });

    function finish(change, text) {
      tv.setChoice(input, change, told(text));
      Launcher.closePanel(panel);
    }
    function choose(d) { finish({ device: d.id }, (input.port || input.name) + ' is now ' + model.shortName(d) + (tv.hasPicture(input) && !input.portKey ? ', with your own picture' : '')); }

    var two = panes(root, side, SIDE, main, LIST), mainGrid = two.main, focusMain = two.focusMain;

    function deviceCell(d) {
      return { cls: 'device', ok: function () { choose(d); }, draw: function (e) {
        var pic = el('div', 'shot', null, e);
        // A logo says more than a plain box does.
        var logo = d.picture.kind === 'generic' ? ui.logo(d.logo, 200, 110) : null;
        pic.appendChild(logo || ui.picture(d.picture, 310, 196));
        el('div', 'name', d.name, e);
      } };
    }

    function open(i) {
      if (i === shown) return;
      shown = i;
      var g = groups[i];
      if (g.special) return g.special();
      var list = g.list || devices.list(g.category);
      mainGrid.set(ui.gridRows(list, { cols: 3, left: EDGE, top: EDGE, width: 376, height: 330, gap: 22, gapX: 23, cell: deviceCell }));
    }

    function note(text, list) {
      mainGrid.set(ui.gridRows(list, { cols: 1, left: EDGE, top: 330, width: 760, height: 98, gap: 12, gapX: 0, cell: function (x) { x.cls = 'row button'; return x; } }), function (page) {
        ui.place(el('div', 'note', text, page), { left: EDGE + 24, top: EDGE + 10, width: 1100 });
      });
    }

    function ownPicture() {
      var list = [], onTv = !!(window.PalmSystem || window.webOSSystem);
      if (!onTv) list.push(row('Choose a picture', function () {
        Launcher.pictures.pick(function (err, picture) {
          if (err) return say(err.message, 5000);
          tv.setPicture(input, picture, told('The picture is saved'));
          Launcher.closePanel(panel);
        });
      }));
      // Glasshouse reads what is saved once, as the page opens.
      if (onTv) list.push(row('Show the picture I picked', function () { location.reload(); }));
      if (tv.hasPicture(input)) list.push(row('Remove my picture', function () { tv.setPicture(input, null, told('The picture is removed')); Launcher.closePanel(panel); }));
      note(onTv ? 'On a phone or computer on the same network, open http://your-TV’s-address:' + (location.port || 80) + '/home/launcher/#pictures and pick a picture there. LG’s network settings show the address. Then press OK here.'
        : 'Pick any picture on this device. It is made smaller and kept on the TV.', list);
    }

    function notListed() {
      var list = [];
      if (unknown) {
        list.push(row('Switch to it as it is', function () { tv.setChoice(input, { asked: true }); Launcher.closePanel(panel); Launcher.api.switchTo(input); }));
      } else if (chosen) {
        list.push(row('Forget my choice', function () { finish({ device: null, asked: null }, 'Your choice is forgotten'); }));
      }
      note(unknown ? 'It keeps the plain picture, and OK switches straight to it from now on. Hold OK on it to choose a device or give it a name later.'
        : chosen ? 'The launcher works out by itself again what it is.'
        : 'Choose the closest one, or add a picture of your own. Hold OK on the input to give it another name.', list);
    }

    var pick = groups.map(function (g, i) { return row(g.name, function () { open(i); focusMain(true); }); });
    two.side.set(column(pick, 480, 98, 6));
    open(0);

    panel.key = function (name) { return two.key(name, open); };
    panel.update = function () { input = follow(panel, input); };
    Launcher.openPanel(panel);
    if (unknown || groups[0].list.length) focusMain(true);
  }

  // ---- All apps
  function apps() {
    var root = screen('all-apps'), panel = { el: root }, first = true;
    var grid = ui.grid(box(root, 96, 56, 1728, 1080 - 56 - EDGE * 2), 1080 - 56);

    function inputCell(input) {
      return { cls: 'input' + (input.empty ? ' empty' : ''), id: input.key, ok: function () { Launcher.api.open(input); }, hold: function () { options(input, true); }, draw: function (e) {
        el('div', 'shot', null, e).appendChild(ui.picture(input.picture, 180, 92));
        el('div', 'name', input.name, e);
      } };
    }
    function appCell(app) {
      return { cls: 'app', id: app.id, ok: function () { Launcher.api.openApp(app); }, draw: function (e) {
        el('div', 'shot', null, e).appendChild(ui.appIcon(app, 112));
        el('div', 'name', app.title, e);
      } };
    }
    function pill(text, ok, id) { return { cls: 'pill', id: id || text, ok: ok, draw: function (e) { el('span', '', text, e); } }; }

    panel.update = function (s) {
      var rows = [], heads = [], y = EDGE, api = Launcher.api;
      function add(list, o) {
        if (!list.length) return;
        o.top = y;
        o.left = EDGE;
        rows = rows.concat(ui.gridRows(list, o));
        y += Math.ceil(list.length / o.cols) * (o.height + o.gap) - o.gap;
      }
      function head(text) { heads.push([text, y + 34]); y += 124; }
      // Inputs stay within reach here too, the last one opened first.
      var at = Math.max(0, model.indexOf(s.inputs, s.last));
      add([].concat(s.inputs.slice(at, at + 1), s.inputs.slice(0, at), s.inputs.slice(at + 1)).slice(0, 5), { cols: 5, width: 331, height: 176, gap: 18, gapX: 18, cell: inputCell });
      var start = rows.length;
      head('Apps');
      add(s.apps, { cols: 6, width: 268, height: 212, gap: 24, gapX: 24, lead: 110, cell: appCell });
      if (s.moreApps.length) { head('More apps'); add(s.moreApps, { cols: 6, width: 268, height: 212, gap: 24, gapX: 24, lead: 110, cell: appCell }); }
      y += 44;
      var pills = [];
      if (s.liveTv) pills.push(pill('Live TV', api.openLiveTv));
      pills.push(pill('LG Home', api.lgHome), pill('Settings', api.showSettings));
      s.extras.forEach(function (x) { pills.push(pill(x.name, function () { api.openExtra(x); }, x.id)); });
      add(pills, { cols: 6, width: 268, height: 88, gap: 20, gapX: 24, cell: function (p) { return p; } });
      rows[rows.length - 1].height += 40;
      grid.set(rows, function (page) {
        heads.forEach(function (h) { ui.place(el('h2', '', h[0], page), { left: EDGE, top: h[1] }); });
        ui.place(api.clock(el('div', 'time', null, page)), { left: 1448, top: heads[0][1] + 6, width: 300 });
      }, !first);
      if (first && rows[start]) grid.to(start, 0);
      first = false;
    };
    panel.key = grid.key;
    Launcher.openPanel(panel);
  }

  // ---- Settings
  function settings() {
    var root = screen('settings'), panel = { el: root };
    el('h1', '', 'Settings', root);
    var SECTIONS = [['Layout', layouts], ['Inputs', inputs], ['Apps', appList], ['Clock', clock]];
    var side = box(root, 76, 200, 440, 780), title = el('h2', '', '', root), intro = el('p', '', '', root);
    var main = box(root, 600, 236, 1224, 824);
    var shown = 0, two = panes(root, side, 780, main, 784), mainGrid = two.main, focusMain = two.focusMain;
    function layouts(s, keepPlace) {
      intro.textContent = 'Your inputs, names and hidden devices stay the same in all of them.';
      var ready = Launcher.LAYOUTS.filter(function (l) { return l.ready; });
      mainGrid.set(ui.gridRows(ready, { cols: 3, left: EDGE, top: EDGE, width: 386, height: 296, gap: 30, gapX: 32, cell: function (l) {
        return { cls: 'layout-choice', ok: function () { Launcher.chooseLayout(l.id, told()); }, draw: function (e) {
          var img = el('img', '', null, el('div', 'shot', null, e));
          img.alt = '';
          img.onerror = function () { img.style.visibility = 'hidden'; };
          img.src = 'layouts/' + l.id + '/preview.webp';
          el('div', 'name', l.name + (Launcher.layoutInUse() === l.id ? ', in use' : ''), e);
        } };
      } }), null, keepPlace);
    }

    function list(rows, keepPlace) {
      mainGrid.set(column(rows, 1180, 98, 6), null, keepPlace);
      if (!rows.length) focusMain(false);
    }

    function inputs(s, keepPlace) {
      intro.textContent = 'Press OK on one to change its device, name or place, or to hide it. Holding OK on it on the first screen does the same.';
      list(s.inputs.concat(s.hiddenInputs).map(function (i) {
        return row(i.name, function () { Launcher.api.showOptions(i); }, i.hidden ? 'Hidden' : i.label, i.key);
      }), keepPlace);
    }

    // Pressed again before Glasshouse has answered, it goes back to how it was.
    var asked = {};
    function flip(a, hidden) {
      var mine = asked[a.id] = { hidden: !(asked[a.id] ? asked[a.id].hidden : hidden) }, now = mine.hidden;
      function waiting() { return asked[a.id] === mine; }
      Launcher.api.sayLate((now ? 'Hiding ' : 'Showing ') + a.title + '…', waiting);
      tv.setHidden('app', a, now, function (err) {
        if (!waiting()) return;
        delete asked[a.id];
        told(a.title + (now ? ' is hidden' : ' is shown again'))(err);
      });
    }

    var appOrder = [];
    function appList(s, keepPlace) {
      intro.textContent = 'Press OK on one to show or hide it. The Glasshouse dashboard can change their order.';
      // One just hidden keeps its place while this screen is open, so that OK brings it back.
      function place(a) { if (appOrder.indexOf(a.id) < 0) appOrder.push(a.id); }
      function entry(hidden) {
        return function (a) {
          place(a);
          return row(a.title, function () { flip(a, hidden); }, hidden ? 'Hidden' : 'Shown', a.id);
        };
      }
      var rows = s.apps.map(entry(false)).concat(s.moreApps.map(entry(false)), s.hiddenApps.map(entry(true)));
      list(rows.sort(function (a, b) { return appOrder.indexOf(a.id) - appOrder.indexOf(b.id); }), keepPlace);
    }

    function clock(s, keepPlace) {
      intro.textContent = 'How the time is written.';
      list([true, false].map(function (on) {
        var example = model.time(new Date(2026, 0, 1, 20, 40), on);
        return row(on ? '24-hour, ' + example : '12-hour, ' + example, function () { tv.setSetting('clock24', on, told()); }, s.settings.clock24 === on ? 'In use' : '');
      }), keepPlace);
    }

    function open(i, keepPlace) {
      shown = i;
      title.textContent = SECTIONS[i][0];
      SECTIONS[i][1](tv.state, keepPlace);
    }

    two.side.set(column(SECTIONS.map(function (s, i) { return row(s[0], function () { open(i); focusMain(true); }); }), 440, 98, 6));
    panel.update = function () { open(shown, true); };
    panel.key = function (name) { return two.key(name, function (i) { if (i !== shown) open(i); }); };
    Launcher.openPanel(panel);
  }

  Launcher.panels = { options: options, picker: picker, apps: apps, settings: settings };
})();
