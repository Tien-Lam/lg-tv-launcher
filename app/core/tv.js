/*
 * The launcher's link to the TV: reads inputs, apps and saved choices through
 * window.Glasshouse, keeps Launcher.tv.state up to date, and opens things.
 */
(function () {
  var Launcher = window.Launcher;
  var model = Launcher.model;
  var RETRY_MS = 2000;
  var CHANNELS_MS = 1500; // How long the inputs wait for the list of channels
  var HISTORY = 300;
  // Glasshouse keeps 256 KB. Pictures leave the rest for names, devices and history.
  var PICTURES = 240000;

  var changed = function () {};
  var catalogue = null, channels = [], saved = null, reading = 0, retry = null, late = null, waiting = [];

  var tv = Launcher.tv = {
    // What layouts draw; docs/LAYOUTS.md describes it.
    state: { ready: false, inputs: [], hiddenInputs: [], extras: [], apps: [], moreApps: [], hiddenApps: [],
      liveTv: false, last: null, history: [], settings: { layout: null, clock24: true } }
  };

  function build() {
    if (!catalogue) return;
    var known = saved || model.saved({});
    var s = tv.state, list = model.inputs(catalogue.inputs, known, window.LauncherDevices), apps = model.apps(catalogue.apps);
    s.inputs = list.inputs;
    s.hiddenInputs = list.hidden;
    s.extras = list.extras;
    s.tuner = list.tuner;
    s.liveTv = !!list.tuner && channels.length > 0;
    s.apps = apps.apps;
    s.moreApps = apps.moreApps;
    s.hiddenApps = apps.hiddenApps;
    s.last = known.last;
    s.history = known.history.map(function (h) { return { kind: h[0], key: h[1], at: h[2] }; });
    s.settings = { layout: known.layout, clock24: known.clock24 };
    s.ready = true;
    var ports = saved && model.ports(list.inputs.concat(list.hidden), saved);
    if (ports) keep('ports', ports);
    changed(s);
  }

  // Saves one value. Until the saved choices have been read, nothing may replace them.
  function keep(key, value, cb) {
    cb = cb || function () {};
    if (!window.Glasshouse.storage) return cb(new Error('This version of Glasshouse cannot save choices'));
    if (!saved) return cb(new Error('Saved choices are not loaded yet'));
    if (key.indexOf('picture:') === 0) saved.pictures[key.slice(8)] = value; else saved[key] = value;
    window.Glasshouse.storage.set(key, value, cb);
  }

  // Saves something the owner chose and shows it at once. If it is refused, what is really saved comes back.
  function choose(key, value, cb) {
    var picture = key.indexOf('picture:') === 0, within = saved && (picture ? saved.pictures : saved);
    var name = picture ? key.slice(8) : key, before = within && within[name];
    keep(key, value, function (err) {
      // Unless it has been changed again since.
      if (err && within && within[name] === value) { within[name] = before; build(); }
      if (cb) cb(err);
    });
    build();
  }

  function readStore(cb) {
    if (saved || !window.Glasshouse.storage) return cb(null);
    window.Glasshouse.storage.all(function (err, values) {
      if (!err) saved = model.saved(values);
      cb(err);
    });
  }

  // Reads everything again, then calls cb. Glasshouse may still be starting, so it is asked until it answers.
  tv.refresh = function (cb) {
    var mine = ++reading;
    if (cb) waiting.push(cb);
    clearTimeout(retry);
    clearTimeout(late);
    readStore(function (storeErr) {
      window.Glasshouse.catalogue(function (err, c) {
        if (mine !== reading) return;
        var usable = !err && model.catalogue(c);
        if (storeErr || !usable) retry = setTimeout(function () { tv.refresh(); }, RETRY_MS);
        if (!usable) return;
        // The catalogue and what is drawn from it change together: moving an input compares them.
        function show() {
          if (mine !== reading) return;
          clearTimeout(late);
          catalogue = usable;
          build();
          waiting.splice(0).forEach(function (fn) { fn(); });
        }
        late = setTimeout(show, CHANNELS_MS);
        window.Glasshouse.channels(function (chErr, list) {
          if (mine !== reading) return;
          if (!chErr) channels = Array.isArray(list) ? list : [];
          show();
        });
      });
    });
  };

  tv.start = function (fn) {
    changed = fn;
    window.Glasshouse.onChanged(function () { tv.refresh(); });
    if (window.Glasshouse.storage && window.Glasshouse.storage.onChange) {
      window.Glasshouse.storage.onChange(function () { saved = null; tv.refresh(); });
    }
    tv.refresh();
  };

  function log(kind, key) {
    if (!saved) return;
    var h = saved.history.concat([[kind, key, new Date().getTime()]]);
    if (kind === 'input') keep('last', key);
    keep('history', h.slice(-HISTORY));
    build();
  }

  // open('input', view), open('app', app), open('extra', extra), open('livetv') or open('lghome').
  tv.open = function (kind, item, cb) {
    var g = window.Glasshouse;
    function done(err) {
      if (!err && (kind === 'input' || kind === 'app')) log(kind, kind === 'input' ? item.key : item.id);
      cb(err || null);
    }
    if (kind === 'lghome') return g.lgHome(done);
    if (kind === 'livetv') return tv.state.tuner ? g.open('input', tv.state.tuner.id, done) : done(new Error('No tuner'));
    g.open(kind === 'app' ? 'app' : 'input', item.id, done);
  };

  // What is saved for one input: { device, name, asked }, any of them missing.
  tv.choice = function (input) { return saved && saved.inputs[input.key] || {}; };
  tv.hasPicture = function (input) { return !!(saved && saved.pictures[input.key]); };

  // Changes what is saved for one input: any of { device, name, asked }, with null to clear one.
  tv.setChoice = function (input, change, cb) {
    var all = {}, one = {}, k;
    if (!saved) return keep('inputs', null, cb);
    for (k in saved.inputs) if (saved.inputs.hasOwnProperty(k)) all[k] = saved.inputs[k];
    for (k in all[input.key]) if (all[input.key].hasOwnProperty(k)) one[k] = all[input.key][k];
    for (k in change) {
      if (!change.hasOwnProperty(k)) continue;
      if (change[k] === null) delete one[k]; else one[k] = change[k];
    }
    all[input.key] = one;
    choose('inputs', all, cb);
  };

  // picture: { src, w, h } with a data: address, or null to go back to the bundled one.
  tv.setPicture = function (input, picture, cb) {
    var size = picture ? picture.src.length : 0, k;
    for (k in saved && saved.pictures) if (k !== input.key && saved.pictures[k]) size += saved.pictures[k].src.length;
    if (picture && size > PICTURES) return cb && cb(new Error('There is no room for another picture. Remove one first.'));
    choose('picture:' + input.key, picture, cb);
  };

  tv.setSetting = function (key, value, cb) { choose(key, value, cb); };

  // Hidden inputs and apps, and their order, are Glasshouse's own and shared with its dashboard.
  // cb follows once the screen shows the change.
  function shared(call, args, cb) {
    var g = window.Glasshouse;
    if (!g[call]) return cb(new Error('This needs a newer version of Glasshouse'));
    g[call].apply(g, args.concat([function (err) { if (err) cb(err); else tv.refresh(function () { cb(null); }); }]));
  }
  tv.setHidden = function (kind, item, hidden, cb) { shared('setHidden', [kind, item.id, hidden], cb); };

  // Moves an input past its neighbour on screen: by is -1 or 1.
  tv.move = function (input, by, cb) {
    var shown = tv.state.inputs, at = model.indexOf(shown, input.key), other = shown[at + by];
    if (at < 0 || !other) return cb(null);
    var ids = catalogue.inputs.map(function (i) { return i.id; });
    var a = ids.indexOf(input.id), b = ids.indexOf(other.id);
    ids.splice(a, 1);
    ids.splice(b, 0, input.id);
    shared('setOrder', ['input', ids], cb);
  };
})();
