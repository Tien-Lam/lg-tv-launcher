/*
 * Right now: one input large on the screen, the one usually opened at this day
 * and time, with the others in a row under it and the apps in the top corner.
 */
(function () {
  var Launcher = window.Launcher;
  var HOUR = 3600000, DAY = 24 * HOUR;

  // ---- What to suggest. Nothing here touches the page, so it is tested alone.
  var AROUND = 2 * HOUR;     // How far from this time of day still counts as "this time"
  var NIGHT_ENDS = 5;        // Until then it is still last night: 1:00 on Saturday is Friday night
  var WEEKS = 5, DAYS = 14;  // How far back each kind of habit looks
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

  function weekday(date) { return (date.getDay() + (date.getHours() < NIGHT_ENDS ? 6 : 0)) % 7; }
  function weekend(date) { var d = weekday(date); return d === 0 || d === 6; }

  function partOfDay(date) {
    var h = date.getHours();
    return h < NIGHT_ENDS || h >= 20 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  }

  // This time of day, some days ago. Counted in days, so summer time does not shift it.
  function daysAgo(now, n) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, now.getHours(), now.getMinutes());
  }

  /*
   * The input opened around this time on the most of some earlier days, as
   * { key, count, of }: on count of those `of` days. Null unless that is at least
   * `least` days, and half of the days when any input was opened around this time.
   */
  function habit(opened, days, least) {
    var counts = {}, latest = {}, best = null, of = 0, active = 0, i, j, k;
    for (i = 0; i < days.length; i++) {
      var at = days[i].getTime(), seen = {}, any = false;
      if (at + AROUND < opened[0].at) continue; // Before anything was recorded
      of++;
      for (j = 0; j < opened.length; j++) {
        if (Math.abs(opened[j].at - at) > AROUND) continue;
        k = opened[j].key;
        any = true;
        latest[k] = Math.max(latest[k] || 0, opened[j].at);
        if (!seen[k]) { seen[k] = true; counts[k] = (counts[k] || 0) + 1; }
      }
      if (any) active++;
    }
    for (k in counts) {
      if (!best || counts[k] > counts[best] || counts[k] === counts[best] && latest[k] > latest[best]) best = k;
    }
    return best && counts[best] >= least && counts[best] * 2 >= active ? { key: best, count: counts[best], of: of } : null;
  }

  function times(found, what) {
    return found.count === found.of ? 'each of the last ' + NUMBERS[found.of] + ' ' + what
      : NUMBERS[found.count] + ' of the last ' + NUMBERS[found.of] + ' ' + what;
  }

  /*
   * suggest(state, now): { key, line, why }, or null with no inputs. A habit of
   * this weekday comes first, then one of weekdays or weekends, then the last
   * input opened.
   */
  function suggest(state, now) {
    var can = {}, opened = [], week = [], alike = [], fallback = null, found, i, h, d;
    if (!state.inputs.length) return null;
    for (i = 0; i < state.inputs.length; i++) {
      if (state.inputs[i].empty) continue;
      can[state.inputs[i].key] = true;
      if (!fallback) fallback = state.inputs[i].key;
    }
    for (i = 0; i < state.history.length; i++) {
      h = state.history[i];
      if (h.kind === 'input' && can[h.key] && h.at <= now.getTime()) opened.push(h);
    }
    if (opened.length) {
      for (i = 1; i <= WEEKS; i++) week.push(daysAgo(now, i * 7));
      found = habit(opened, week, 2);
      if (found) {
        d = DAY_NAMES[weekday(now)];
        return { key: found.key, line: d + ' ' + partOfDay(now) + 's are for', why: 'You opened it on ' + times(found, d + 's') + '.' };
      }
      for (i = 1; i <= DAYS; i++) if (weekend(daysAgo(now, i)) === weekend(now)) alike.push(daysAgo(now, i));
      found = habit(opened, alike, weekend(now) ? 2 : 3);
      if (found) {
        return { key: found.key, line: (weekend(now) ? 'Weekend ' : 'Weekday ') + partOfDay(now) + 's are for',
          why: 'You opened it around this time on ' + times(found, weekend(now) ? 'weekend days' : 'weekdays') + '.' };
      }
    }
    var early = !opened.length || now.getTime() - opened[0].at < 7 * DAY;
    return {
      key: can[state.last] ? state.last : fallback || state.inputs[0].key,
      line: can[state.last] ? 'Pick up where you left off:' : 'Start with',
      why: early ? 'Suggestions start after a few days of use.' : can[state.last] ? 'It’s the last one you opened.' : null
    };
  }

  Launcher.rightNow = { suggest: suggest, partOfDay: partOfDay };

  // ---- The screen
  var ui = Launcher.ui;
  var LEFT = 96, STEP = 248.57, FIT = 7, APPS = 5;  // Seven tiles fit, STEP apart
  var IDLE_MS = 10 * 60000;
  var LIVE_TV = { key: 'live-tv', name: 'Live TV', label: 'Channels', liveTv: true };

  Launcher.addLayout('right-now', function (root, api) {
    var el = ui.el;
    root.className += ' right-now';
    var clock = el('div', 'clock', null, root);
    var day = el('span', '', null, clock);
    api.clock(el('span', '', null, clock));
    var hero = el('div', 'hero', null, root);
    var words = el('div', 'words', null, root);
    var strip = el('div', 'strip', null, root);
    var row = el('div', 'row', null, strip);
    var corner = el('div', 'corner', null, root);

    // items is what the row shows: the suggestion, the other inputs, then Live TV.
    var state = null, items = [], tiles = [], buttons = [], suggestion = null, heading = null;
    var zone = 'inputs', key = null, at = 0, button = 0, touched = 0, timer = null, sky = null, moving = false, from = 0, first = 0, byPointer = false;

    function idle() { return Math.abs(new Date().getTime() - touched) > IDLE_MS; }
    function touch() { touched = new Date().getTime(); }

    // ---- Focus
    function show(pointed) {
      var i;
      for (i = 0; i < tiles.length; i++) ui.toggle(tiles[i], 'focus', i === at);
      for (i = 0; i < buttons.length; i++) ui.toggle(buttons[i].el, 'focus', zone === 'corner' && i === button);
      ui.toggle(root, 'in-corner', zone === 'corner');
      // The tile cut off by the edge would leave from under a pointer on it.
      if (!pointed) first = ui.inSight(first, at, FIT, items.length);
      ui.slide(row, 'translateX(' + ui.px(-first * STEP) + ')');
    }
    function toInput(i, pointed) {
      if (!items.length) return toCorner(button);
      var before = key;
      zone = 'inputs';
      byPointer = !!pointed;
      at = i;
      key = items[at].key;
      if (key !== before) drawHero();
      show(pointed);
    }
    function toCorner(i) {
      zone = 'corner';
      button = Math.max(0, Math.min(buttons.length - 1, i));
      show();
    }
    function step(by) { if (items.length) toInput((at + by + items.length) % items.length); }

    function open() {
      if (!items.length) return;
      if (items[at].liveTv) api.openLiveTv(); else api.open(items[at]);
    }
    function options() {
      if (!items.length) return;
      if (items[at].liveTv) open(); else api.showOptions(items[at]);
    }

    // ---- The large input
    function shot(item, w, h) { return item.liveTv ? ui.icon('tv', Math.min(w, h) * 0.6) : ui.picture(item.picture, w, h); }

    // The largest size at which the name keeps to two lines.
    function fitName() {
      var rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (heading) ui.fitName(heading, [128, 108, 90, 74], function (e, size) { return e.scrollHeight > size / 100 * rem * 2.3; });
    }

    function drawHero() {
      var item = items[at], line, why, logo;
      ui.clear(hero);
      ui.clear(words);
      heading = null;
      if (!item) {
        el('div', 'name small', 'No inputs to show', words);
        el('div', 'why', 'Hidden ones are in Settings.', words);
        return;
      }
      line = suggestion ? 'Or switch to' : 'Switch to';
      why = item.label;
      if (item.recognised === 'unknown') {
        line = item.port ? 'Found on ' + item.port + ':' : 'Found:';
        why = item.ask ? 'Press OK to choose the device.' : item.port;
      } else if (item.empty) {
        line = 'Nothing plugged into';
        why = (item.name === item.port ? '' : item.port + '. ') + 'Whatever you plug in shows up here.';
      } else if (suggestion && item.key === suggestion.key) { 
        line = suggestion.line;
        why = suggestion.why ? (item.port ? item.port + '. ' : '') + suggestion.why : item.label;
      }

      var stand = el('div', 'stand', null, hero);
      if (!item.liveTv) el('div', 'shadow', null, stand);
      stand.appendChild(shot(item, 800, 560));
      el('div', 'line', line, words);
      logo = item.liveTv || item.empty ? null : ui.logo(item.device.logo, 280, 110);
      if (logo) words.appendChild(logo);
      heading = ui.words(el('div', 'name', null, words), item.name);
      el('div', 'why', why, words);
      fitName();
    }

    // ---- The row and the corner
    // Two of the same say where they are instead: their pictures and the large name say what.
    function shortName(item) {
      var twins = items.filter(function (x) { return x.name === item.name; }).length > 1;
      return twins && item.port ? item.port : item.name.replace(/^Nintendo /, '').replace(/^PlayStation (\d)/, 'PS$1');
    }
    function drawTile(item, i) {
      var tile = el('div', 'tile' + (item.empty ? ' empty' : ''), null, row);
      tile.style.left = ui.px(LEFT + i * STEP);
      el('div', 'shot', null, tile).appendChild(shot(item, 190, 112));
      el('div', 'label', shortName(item), tile);
      ui.pointer(tile, { focus: function () { touch(); toInput(i, true); }, ok: open, hold: options });
      return tile;
    }

    function addButton(picture, name, ok) {
      var i = buttons.length, e = el('div', 'button', null, corner);
      e.appendChild(picture);
      el('div', 'title', name, e);
      ui.pointer(e, { focus: function () { touch(); toCorner(i); }, ok: ok });
      buttons.push({ el: e, ok: ok });
    }
    function drawCorner() {
      ui.clear(corner);
      buttons = [];
      state.apps.slice(0, APPS).forEach(function (a) { addButton(ui.appIcon(a, 76), a.title, function () { api.openApp(a); }); });
      addButton(ui.icon('apps', 38), 'All apps', api.showApps);
      addButton(ui.icon('settings', 38), 'Settings', api.showSettings);
    }

    // ---- What is where
    function arrange(again) {
      var now = new Date(), first, i;
      again = again && !moving; // The one being moved stays in focus.
      first = suggestion ? Launcher.model.indexOf(state.inputs, suggestion.key) : -1;
      if (again || first < 0) {
        suggestion = suggest(state, now);
        first = suggestion ? Launcher.model.indexOf(state.inputs, suggestion.key) : -1;
      }
      var had = items.length, was = at;
      items = state.inputs.slice();
      // While one is being moved the row is in the owner's order, to show where it goes.
      if (first > 0 && !moving) items.unshift(items.splice(first, 1)[0]);
      if (state.liveTv) items.push(LIVE_TV);
      ui.clear(row);
      tiles = items.map(drawTile);

      // The same input stays focused, unless there is a new suggestion to show.
      i = again ? 0 : Launcher.model.indexOf(items, key);
      at = i >= 0 ? i : Math.max(0, Math.min(items.length - 1, at));
      key = items.length ? items[at].key : null;
      if (again) zone = 'inputs';
      if (zone === 'inputs' && items.length) show(byPointer && !again && at === was && items.length === had); else toCorner(button);
      // Last, as these measure: a tile measured before it is in focus would fade in again.
      drawHero();
      tiles.forEach(function (tile, j) { ui.shorten(tile.lastChild, { name: shortName(items[j]), device: items[j].device }); });
    }

    function tick() {
      var now = new Date(), name = DAY_NAMES[now.getDay()] + ', ', part = partOfDay(now);
      if (day.textContent !== name) day.textContent = name;
      if (part !== sky) {
        if (sky) ui.toggle(root, sky, false);
        ui.toggle(root, part, true);
        sky = part;
      }
      clearTimeout(timer);
      timer = setTimeout(function () {
        tick();
        // Left on this screen, it keeps up with the time, but never changes under someone using it.
        var next = state && idle() && suggest(state, new Date());
        if (next && suggestion && (next.key !== suggestion.key || next.line !== suggestion.line)) arrange(true);
      }, 60000 - now.getTime() % 60000 + 50);
    }

    // The suggestion for now, in focus: when Home is pressed and on coming back from an input.
    function restart() {
      touched = 0;
      button = 0;
      if (state) arrange(true);
    }

    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fitName);
    tick();

    return {
      update: function (next) {
        state = next;
        drawCorner();
        // An input just opened is in the history already; moving it now would show as a jump.
        arrange(idle());
      },
      key: function (name) {
        if (!state) return;
        touch();
        if (zone === 'corner') {
          if (name === 'left') toCorner(button - 1);
          else if (name === 'right') toCorner(button + 1);
          else if (name === 'down' || name === 'back') toInput(at);
          else if (name === 'ok' || name === 'hold') buttons[button].ok();
        } else if (name === 'left') step(-1);
        else if (name === 'right') step(1);
        else if (name === 'up') toCorner(button);
        else if (name === 'back') toInput(0);
        else if (name === 'ok') open();
        else if (name === 'hold') options();
      },
      moving: function (now) {
        var place = Launcher.model.indexOf(state.inputs, key);
        if (now) from = place;
        // It goes back to the front, which would look as if the move had failed.
        else if (suggestion && key === suggestion.key && place !== from) api.say('Moved to place ' + (place + 1) + '. The suggestion still comes first.', 4000);
        moving = now;
        arrange(false);
      },
      home: restart,
      covered: function (now) {
        if (now) return clearTimeout(timer);
        tick();
        restart();
      },
      destroy: function () {
        clearTimeout(timer);
        if (document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener('loadingdone', fitName);
      }
    };
  });
})();
