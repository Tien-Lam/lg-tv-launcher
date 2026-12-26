/*
 * The launcher's link to the TV: reads inputs, apps and saved choices through
 * window.Glasshouse, keeps Launcher.tv.state up to date, and opens things.
 */
(function () {
  var Launcher = window.Launcher;
  var model = Launcher.model;
  var RETRY_MS = 2000;
  var HISTORY = 300;

  var changed = function () {};
  var catalogue = null, channels = [], saved = null, reading = 0, retry = null;

  var tv = Launcher.tv = {
    // What layouts draw; docs/LAYOUTS.md describes it.
    state: { ready: false, inputs: [], hiddenInputs: [], extras: [], apps: [], moreApps: [], hiddenApps: [],
      liveTv: false, last: null, history: [], settings: { layout: null, clock24: true } }
  };

  // Everything kept with Glasshouse.storage, in the shape the rest expects.
  function readSaved(values) {
    var s = { inputs: values.inputs || {}, ports: values.ports || {}, pictures: {}, history: values.history || [],
      last: values.last || null, layout: values.layout, clock24: values.clock24 !== false };
    for (var k in values) if (k.indexOf('picture:') === 0) s.pictures[k.slice(8)] = values[k];
    return s;
  }

  function build() {
    if (!catalogue) return;
    var known = saved || readSaved({});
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
    if (key.indexOf('picture:') === 0) {
      if (value) saved.pictures[key.slice(8)] = value; else delete saved.pictures[key.slice(8)];
    } else saved[key] = value;
    window.Glasshouse.storage.set(key, value, cb);
  }

  function readStore(cb) {
    if (saved || !window.Glasshouse.storage) return cb(null);
    window.Glasshouse.storage.all(function (err, values) {
      if (!err) saved = readSaved(values || {});
      cb(err);
    });
  }

  // Reads everything again. Glasshouse may still be starting, so it is asked until it answers.
  tv.refresh = function () {
    var mine = ++reading;
    clearTimeout(retry);
    readStore(function (storeErr) {
      window.Glasshouse.catalogue(function (err, c) {
        if (mine !== reading) return;
        if (storeErr || err) retry = setTimeout(tv.refresh, RETRY_MS);
        if (err) return;
        catalogue = c;
        window.Glasshouse.channels(function (chErr, list) {
          if (mine !== reading) return;
          if (!chErr) channels = list || [];
          build();
        });
      });
    });
  };

  tv.start = function (fn) {
    changed = fn;
    window.Glasshouse.onChanged(tv.refresh);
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
    var all = {}, one = {}, key = input.key, k;
    if (!saved) return keep('inputs', null, cb);
    for (k in saved.inputs) if (saved.inputs.hasOwnProperty(k)) all[k] = saved.inputs[k];
    // Another device chosen for a quiet port took the place of the one last named
    // there, which gets its own choices back when it returns.
    if (change.device && input.portKey) {
      key = input.portKey;
      if (saved.last === input.key) keep('last', key);
    }
    for (k in all[key]) if (all[key].hasOwnProperty(k)) one[k] = all[key][k];
    for (k in change) {
      if (!change.hasOwnProperty(k)) continue;
      if (change[k] === null) delete one[k]; else one[k] = change[k];
    }
    all[key] = one;
    keep('inputs', all, cb);
    build();
  };

  // picture: { src, w, h } with a data: address, or null to go back to the bundled one.
  tv.setPicture = function (input, picture, cb) {
    keep('picture:' + input.key, picture, function (err) {
      // Refused, most likely for room: forget it here too.
      if (err && picture && saved) delete saved.pictures[input.key];
      build();
      if (cb) cb(err);
    });
  };

  tv.setSetting = function (key, value, cb) { keep(key, value, cb); build(); };

  // Hidden inputs and apps, and their order, are Glasshouse's own and shared with its dashboard.
  function shared(call, args, cb) {
    var g = window.Glasshouse;
    if (!g[call]) return cb(new Error('This needs a newer version of Glasshouse'));
    g[call].apply(g, args.concat([function (err) { if (!err) tv.refresh(); cb(err || null); }]));
  }
  tv.setHidden = function (kind, item, hidden, cb) { shared('setHidden', [kind, item.id, hidden], cb); };

  // Moves an input past its neighbour on screen: by is -1 or 1.
  // Moves an input past the one beside it, or past another that the layout shows there.
  tv.move = function (input, by, cb, past) {
    var shown = tv.state.inputs, at = model.indexOf(shown, input.key), other = shown[past ? model.indexOf(shown, past.key) : at + by];
    if (at < 0 || !other || other.key === input.key) return cb(null);
    var ids = catalogue.inputs.map(function (i) { return i.id; });
    var a = ids.indexOf(input.id), b = ids.indexOf(other.id);
    if (a < 0 || b < 0) return cb(null); // Its id has just changed: the next press has the new one.
    ids.splice(a, 1);
    ids.splice(b, 0, input.id);
    shared('setOrder', ['input', ids], function (err) {
      // Shown before Glasshouse is read again, so that the next move starts from here.
      if (!err) {
        // What appeared in the meantime goes last, as Glasshouse puts it.
        var place = function (i) { var at = ids.indexOf(i.id); return at < 0 ? ids.length : at; };
        catalogue.inputs.sort(function (x, y) { return place(x) - place(y); });
        build();
      }
      cb(err);
    });
  };
})();
