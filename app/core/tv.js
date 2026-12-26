/*
 * The launcher's link to the TV: reads inputs, apps and saved choices through
 * window.Glasshouse, keeps Launcher.tv.state up to date, and opens things.
 */
(function () {
  var Launcher = window.Launcher;
  var model = Launcher.model;
  var RETRY_MS = 2000;
  var CHANNELS_MS = 1000; // How long the first screen waits for the list of channels
  var HISTORY = 300;
  // Glasshouse keeps 256 KB. Pictures leave the rest for names, devices and history.
  var PICTURES = 240000;

  var changed = function () {};
  var catalogue = null, channels = null, saved = null, reading = 0, retry = null, late = null, waiting = [];
  var saving = 0, outdated = false; // Saves on their way, and whether to read the store again after them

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
    remember();
    changed(s);
  }

  // Keeps the device on each port, but not from a choice that may yet be refused.
  function remember() {
    var ports = saved && !saving && tv.state.ready && model.ports(tv.state.inputs.concat(tv.state.hiddenInputs), saved);
    if (ports) keep('ports', ports);
  }

  // Saves one value. Until the saved choices have been read, nothing may replace them.
  function keep(key, value, cb) {
    cb = cb || function () {};
    if (!window.Glasshouse.storage) return cb(new Error('This version of Glasshouse cannot save choices'));
    if (!saved) return cb(new Error('Saved choices are not loaded yet'));
    if (key.indexOf('picture:') === 0) saved.pictures[key.slice(8)] = value; else saved[key] = value;
    saving++;
    window.Glasshouse.storage.set(key, value, function (err) {
      saving--;
      cb(err);
      if (outdated && !saving) reread(); else remember();
    });
  }

  /*
   * Saves something the owner chose and shows it at once. If it is refused, what
   * was saved last comes back, unless something newer is on its way.
   */
  var choices = {};
  function choose(key, value, cb) {
    var picture = key.indexOf('picture:') === 0, within = saved && (picture ? saved.pictures : saved);
    var name = picture ? key.slice(8) : key, c = choices[key] = choices[key] || { waiting: 0, newest: 0 };
    if (within && !c.waiting) c.saved = within[name];
    var mine = ++c.newest;
    c.waiting++;
    keep(key, value, function (err) {
      c.waiting--;
      if (!err) c.saved = value; else if (mine === c.newest) c.refused = mine;
      if (within && c.refused === c.newest) { within[name] = c.saved; build(); }
      if (cb) cb(err);
    });
    build();
  }

  function readStore(cb) {
    if (saved || !window.Glasshouse.storage) return cb(null);
    window.Glasshouse.storage.all(function (err, values) {
      // A slow answer must not replace what has been chosen since a quicker one.
      if (!err && !saved) saved = model.saved(values);
      cb(err);
    });
  }

  function reread() { outdated = false; saved = null; tv.refresh(); }

  function settle(fresh) { waiting.splice(0).forEach(function (fn) { fn(fresh); }); }

  /*
   * Reads everything again, then calls cb(true), or cb(false) when it could not.
   * Glasshouse may still be starting, so it is asked until it answers.
   */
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
        if (!usable) return settle(false);
        // The catalogue and what is drawn from it change together: moving an input compares them.
        function show() {
          if (mine !== reading) return;
          clearTimeout(late);
          channels = channels || [];
          catalogue = usable;
          build();
          settle(true);
        }
        // Only the first time is there no list of channels yet to go by.
        if (channels) show(); else late = setTimeout(show, CHANNELS_MS);
        window.Glasshouse.channels(function (chErr, list) {
          if (mine !== reading) return;
          var before = channels && channels.length > 0;
          channels = !chErr && Array.isArray(list) ? list : channels || [];
          if (before !== channels.length > 0) show();
        });
      });
    });
  };

  tv.start = function (fn) {
    changed = fn;
    window.Glasshouse.onChanged(function () { tv.refresh(); });
    if (window.Glasshouse.storage && window.Glasshouse.storage.onChange) {
      window.Glasshouse.storage.onChange(function () { if (saving) outdated = true; else reread(); });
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
  // Pictures for what is not plugged in now: [{ key, name, port, picture }].
  tv.sparePictures = function () {
    var s = tv.state, here = s.inputs.concat(s.hiddenInputs).filter(function (i) { return !i.empty; });
    return Object.keys(saved ? saved.pictures : {}).filter(function (k) { return saved.pictures[k] && model.indexOf(here, k) < 0; }).map(function (k) {
      var port = /^hdmi(\d)\|/.exec(k), label = port ? 'HDMI ' + port[1] : '';
      return { key: k, name: tv.choice({ key: k }).name || k.split('|')[1] || label || k, port: label, picture: saved.pictures[k] };
    });
  };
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
  // cb(null, fresh) follows once the screen shows the change, or with fresh false when it could not be read.
  function shared(call, args, cb) {
    var g = window.Glasshouse;
    if (!g[call]) return cb(new Error('This needs a newer version of Glasshouse'));
    g[call].apply(g, args.concat([function (err) { if (err) cb(err); else tv.refresh(function (fresh) { cb(null, fresh); }); }]));
  }
  tv.setHidden = function (kind, item, hidden, cb) { shared('setHidden', [kind, item.id, hidden], cb); };

  // Moves an input past the one beside it, or past another that the layout shows there.
  tv.move = function (input, by, cb, past) {
    var shown = tv.state.inputs, at = model.indexOf(shown, input.key), other = shown[past ? model.indexOf(shown, past.key) : at + by];
    if (at < 0 || !other || other.key === input.key) return cb(null);
    var ids = catalogue.inputs.map(function (i) { return i.id; });
    var a = ids.indexOf(input.id), b = ids.indexOf(other.id);
    if (a < 0 || b < 0) return cb(null); // Its id has just changed: the next press has the new one.
    ids.splice(a, 1);
    ids.splice(b, 0, input.id);
    shared('setOrder', ['input', ids], cb);
  };
})();
