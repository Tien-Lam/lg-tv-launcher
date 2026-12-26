/*
 * A stand-in for the script Glasshouse adds to a launcher (version 8), so the
 * launcher runs in a computer's browser. It answers as
 * docs/development/WRITING-LAUNCHERS.md in Glasshouse describes. Never packaged.
 *
 * ?tv=<name> picks what is plugged in, from TVS below.
 * window.FakeTV changes things while the page is open:
 *   FakeTV.plug(port, 'Name')   FakeTV.unplug(port)     FakeTV.set({ inputs: [...] })
 *   FakeTV.cover(true)          FakeTV.home()           FakeTV.fail('No answer') / FakeTV.fail(null)
 *   FakeTV.saver(true)          the screen saver, which the next key ends
 *   FakeTV.stop() / FakeTV.start()   as while Glasshouse is starting
 *   FakeTV.reset()              forgets everything saved
 *   FakeTV.opened               what the launcher has opened, newest last
 */
(function () {
  function hdmi(port, title, cec) {
    return { id: 'hdmi' + port + (cec === false ? '' : ':' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-')), title: title, port: port };
  }
  function empty(port) { return { id: 'hdmi' + port, title: 'HDMI ' + port, port: port, unused: true }; }
  function plain(port) { return { id: 'hdmi' + port, title: 'HDMI ' + port, port: port }; }
  var TUNER = { id: 'tv', title: 'TV', port: 0, tuner: true };
  var EXTRAS = [{ id: 'airplay', title: 'AirPlay', port: 0 }, { id: 'screenshare', title: 'Screen Share', port: 0 }, { id: 'allinputs', title: 'All Inputs', port: 0 }];

  var TVS = {
    // Every kind at once: recognised, sharing a port, and unknown. The default.
    mixed: [hdmi(1, 'PlayStation 5'), hdmi(3, 'Switch 2'), hdmi(2, 'Xbox'), hdmi(2, 'Apple TV'), hdmi(2, 'DP-UB820'), plain(4)],
    simple: [hdmi(1, 'Apple TV'), hdmi(2, 'PlayStation 5'), empty(3), empty(4)],
    unknown: [plain(1), hdmi(2, 'MIBOX-X9'), plain(3), empty(4)],
    many: [hdmi(1, 'PlayStation 5'), hdmi(2, 'AVR-X2800H'), hdmi(2, 'Xbox'), hdmi(2, 'Apple TV'), hdmi(2, 'DP-UB820'), hdmi(2, 'SHIELD'), hdmi(3, 'Switch 2'), hdmi(3, 'Steam Deck'), plain(4), { id: 'usb:stick', title: 'Holiday photos', port: 0 }],
    one: [hdmi(2, 'PlayStation 5')],
    empty: [empty(1), empty(2), empty(3), empty(4)],
    none: []
  };

  var APPS = [['netflix', 'Netflix', '#0c0c0e', '#e50914'], ['youtube.leanback.v4', 'YouTube', '#f4f4f4', '#f00'], ['amazon', 'Prime Video', '#0f79af', '#fff'],
    ['cdp-30', 'Plex', '#1c2126', '#ebaf00'], ['spotify-beehive', 'Spotify', '#14833b', '#fff'], ['tv.twitch.tv.starshot', 'Twitch', '#7a3ff0', '#fff'],
    ['com.apple.appletv', 'Apple TV', '#101012', '#fff'], ['org.jellyfin.webos', 'Jellyfin', '#1b1436', '#aa8cf0'], ['org.xbmc.kodi', 'Kodi', '#12384f', '#5cc4f2'],
    ['com.crunchyroll', 'Crunchyroll', '#d9601a', '#fff'], ['dazn', 'DAZN', '#f3f3f3', '#0c161c'], ['com.webos.app.browser', 'Web Browser', null, null],
    ['com.webos.app.discovery', 'Apps', '#a50034', '#fff'], ['com.webos.app.lgchannels', 'LG Channels', '#a50034', '#fff']];
  function icon(title, bg, fg) {
    return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="130" height="130"><rect width="130" height="130" fill="' + bg +
      '"/><text x="65" y="90" font-family="sans-serif" font-weight="700" font-size="72" text-anchor="middle" fill="' + fg + '">' + title.charAt(0) + '</text></svg>');
  }

  var query = /[?&]tv=([a-z]+)/.exec(location.search);
  var name = query && TVS[query[1]] ? query[1] : 'mixed';
  var tv = {
    inputs: [TUNER].concat(TVS[name], EXTRAS),
    channels: [{ id: '1_1', number: '1', title: 'One HD', radio: false }, { id: '1_2', number: '2', title: 'Two HD', radio: false }],
    folder: ['com.webos.app.browser', 'com.webos.app.discovery']
  };

  // Kept in this browser, one set for each stand-in TV.
  var SAVED = 'stand-in:' + name;
  var kept = { store: {}, hidden: { app: ['com.webos.app.lgchannels'], input: [] }, order: { app: [], input: [] } };
  try { kept = JSON.parse(localStorage.getItem(SAVED)) || kept; } catch (e) {}
  function keep() { try { localStorage.setItem(SAVED, JSON.stringify(kept)); } catch (e) {} }

  var stopped = /[?&]slow\b/.test(location.search), failure = null, covered = false, saver = false;
  if (stopped) setTimeout(function () { stopped = false; }, 6000);
  var fns = { covered: [], changed: [], home: [], store: [], beat: [], wheel: null };
  function copy(v) { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
  function call(list, arg) { list.slice().forEach(function (fn) { fn(arg); }); }
  function answer(cb, err, value) {
    setTimeout(function () {
      if (typeof cb !== 'function') return;
      if (stopped) cb(new Error('Glasshouse is not answering')); else cb(err || null, copy(value));
    }, 40);
  }
  function arrange(list, kind) {
    var order = kept.order[kind];
    return list.map(function (x, i) { return { x: x, at: order.indexOf(x.id) < 0 ? 1000 + i : order.indexOf(x.id) }; })
      .sort(function (a, b) { return a.at - b.at; })
      .map(function (o) { return o.x; });
  }
  function has(list, id) { return list.some(function (x) { return x.id === id; }); }
  function cover(now) { if (now !== covered) { covered = now; call(fns.covered, now); } }
  function beat() { call(fns.beat, { covered: covered, saver: saver, screenOff: false }); }
  setInterval(beat, 5000);
  function open(kind, id, cb) {
    var known = kind === 'app' ? APPS.some(function (a) { return a[0] === id; }) : kind === 'input' ? has(tv.inputs, id) : kind === 'channel' ? has(tv.channels, id) : kind === 'lg';
    if (stopped) return answer(cb);
    if (failure || !known) return answer(cb, new Error(failure || 'not found'));
    window.FakeTV.opened.push({ kind: kind, id: id });
    if (window.console) console.log('Opened ' + kind + ' ' + id);
    answer(cb);
  }

  window.Glasshouse = {
    version: 8,
    catalogue: function (cb) {
      answer(cb, null, {
        wheelDirection: 'horizontal',
        apps: arrange(APPS.map(function (a) {
          return { id: a[0], title: a[1], icon: a[2] && icon(a[1], a[2], a[3]), hidden: kept.hidden.app.indexOf(a[0]) >= 0, folder: tv.folder.indexOf(a[0]) >= 0 };
        }), 'app'),
        // The tuner is listed only once there are channels.
        inputs: arrange(tv.inputs.filter(function (d) { return !d.tuner || tv.channels.length; }), 'input').map(function (d) {
          return { id: d.id, title: d.title, port: d.port, tuner: d.tuner === true, unused: d.unused === true, hidden: kept.hidden.input.indexOf(d.id) >= 0 };
        })
      });
    },
    channels: function (cb) { answer(cb, null, tv.channels); },
    setHidden: function (kind, id, hidden, cb) {
      var list = kept.hidden[kind].filter(function (x) { return x !== id; });
      if (hidden) list.push(id);
      kept.hidden[kind] = list;
      keep();
      answer(cb);
    },
    setOrder: function (kind, ids, cb) { kept.order[kind] = ids.slice(); keep(); answer(cb); },
    open: open,
    lgHome: function (cb) { open('lg', null, cb); },
    iconUrl: function (id) { return '/api/home/icon?id=' + encodeURIComponent(id); },
    onCovered: function (fn) { fns.covered.push(fn); },
    isCovered: function () { return covered; },
    onHome: function (fn) { fns.home.push(fn); },
    onChanged: function (fn) { fns.changed.push(fn); },
    onBeat: function (fn) { fns.beat.push(fn); },
    onWheel: function (fn) { fns.wheel = fn; },
    setIptv: function () {},
    weather: function (cb) { answer(cb, null, null); },
    iptv: { channels: function (cb) { answer(cb, null, []); }, favourites: function (cb) { answer(cb, null, []); }, guide: function (cb) { answer(cb); } },
    ha: { entities: function (cb) { answer(cb, null, []); }, act: function (id, a, v, cb) { answer(cb); }, openBar: function (cb) { answer(cb); } },
    storage: {
      get: function (key, cb) { answer(cb, null, kept.store[key]); },
      all: function (cb) { answer(cb, null, kept.store); },
      set: function (key, value, cb) {
        var next = copy(kept.store);
        if (value === null || value === undefined) delete next[key]; else next[key] = copy(value);
        if (stopped) return answer(cb);
        if (JSON.stringify(next).length > 256 * 1024) return answer(cb, new Error('A launcher can keep up to 256 KB.'));
        kept.store = next;
        keep();
        answer(cb);
      },
      onChange: function (fn) { fns.store.push(fn); }
    }
  };

  document.addEventListener('wheel', function (e) { if (fns.wheel && e.deltaY && !covered) fns.wheel(e.deltaY > 0 ? 1 : -1, 'horizontal'); });

  window.FakeTV = {
    opened: [],
    tvs: Object.keys(TVS),
    set: function (change) { for (var k in change) tv[k] = change[k]; call(fns.changed); },
    plug: function (port, title) {
      var first = true, next = [];
      tv.inputs.forEach(function (d) {
        if (d.port !== port) return next.push(d);
        if (first) next.push(title ? hdmi(port, title) : plain(port));
        first = false;
      });
      if (first) next.push(title ? hdmi(port, title) : plain(port));
      window.FakeTV.set({ inputs: next });
    },
    unplug: function (port) {
      var first = true;
      window.FakeTV.set({ inputs: tv.inputs.map(function (d) {
        if (d.port !== port) return d;
        if (!first) return null;
        first = false;
        return empty(port);
      }).filter(Boolean) });
    },
    cover: cover,
    // As in Glasshouse, Home comes first and "uncovered" up to five seconds after it.
    home: function () { call(fns.home); saver = false; setTimeout(function () { cover(false); }, 1000); },
    saver: function (now) { saver = now; cover(now); beat(); },
    fail: function (message) { failure = message; },
    stop: function () { stopped = true; },
    start: function () { stopped = false; },
    // As the owner changing a setting on the dashboard.
    dashboard: function (key, value) { kept.store[key] = value; keep(); call(fns.store); },
    saved: function () { return copy(kept); },
    reset: function () { localStorage.removeItem(SAVED); location.reload(); }
  };
})();
