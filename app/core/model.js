/*
 * Turns what Glasshouse reports, and what the owner has saved, into the state
 * layouts draw. Nothing here touches the page or the TV, so it is tested alone.
 */
(function () {
  var Launcher = window.Launcher = window.Launcher || {};
  var model = Launcher.model = {};

  // A name HDMI-CEC reports holds 14 characters at most: a longer one was typed.
  var CEC_NAME = 14;

  // The TV's own label for a port, which says nothing about the device in it.
  function portName(title) { return !title || /^(hdmi|input)[\s_-]*\d$/i.test(title); }

  function clean(s) { return String(s || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''); }

  // "Apple TV 4K (2nd generation)" is for picking the right one. On screen it is an Apple TV 4K.
  model.shortName = function (device) { return device.name.replace(/ \([^()]*\)$/, ''); };

  function object(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function text(v) { return typeof v === 'string' && /\S/.test(v) ? v : null; }

  /*
   * Everything kept with Glasshouse.storage, in the shape the rest expects.
   * Anything on the TV can write there, so what makes no sense is left out.
   */
  model.saved = function (values) {
    values = object(values);
    var s = { inputs: {}, ports: {}, pictures: {}, last: text(values.last), layout: values.layout, clock24: values.clock24 !== false };
    var inputs = object(values.inputs), ports = object(values.ports), k, v, one;
    for (k in inputs) {
      v = object(inputs[k]);
      one = s.inputs[k] = {};
      if (text(v.device)) one.device = v.device;
      if (text(v.name)) one.name = v.name;
      if (v.asked) one.asked = true;
    }
    for (k in ports) {
      v = object(ports[k]);
      if (text(v.title)) s.ports[k] = { title: v.title };
    }
    for (k in values) {
      v = object(values[k]);
      if (k.indexOf('picture:') === 0 && /^data:image\//.test(v.src) && v.w > 0 && v.h > 0) s.pictures[k.slice(8)] = { src: v.src, w: v.w, h: v.h };
    }
    s.history = (Array.isArray(values.history) ? values.history : []).filter(function (h) {
      return Array.isArray(h) && text(h[0]) && text(h[1]) && typeof h[2] === 'number';
    });
    return s;
  };

  // What Glasshouse.catalogue answered, or null when it is not a catalogue.
  model.catalogue = function (c) {
    function there(x) { return !!x; }
    if (!c || !Array.isArray(c.inputs) || !Array.isArray(c.apps)) return null;
    return { inputs: c.inputs.filter(there), apps: c.apps.filter(there) };
  };

  // What Glasshouse lists beside the inputs: things to open, not things plugged in.
  function isExtra(input) {
    return /^(airplay|screenshare|allinputs)$/.test(input.id) || /^dms:/.test(input.id);
  }

  /*
   * What the owner's choices are saved under. An input's id can change with its
   * name, so this is the port and the name the TV reports.
   */
  function keyFor(input, used) {
    var base = (input.port ? 'hdmi' + input.port : String(input.id).split(':')[0]) + '|' + clean(input.title).toLowerCase();
    var key = base, n = 2;
    while (used[key]) key = base + '|' + n++;
    used[key] = true;
    return key;
  }

  function portLabel(input) {
    if (input.port) return 'HDMI ' + input.port;
    if (/^usb/.test(input.id)) return 'USB';
    if (/^av/.test(input.id)) return 'AV';
    if (/^comp/.test(input.id)) return 'Component';
    return '';
  }

  /*
   * A device that has gone quiet leaves only its port's label. It is still the
   * one last named there, unless the owner has said what the port itself is.
   */
  function withName(raw, saved) {
    var before = saved.ports[raw.port], key = keyFor(raw, {}), own = saved.inputs[key] || {};
    if (raw.unused || !portName(raw.title) || !before || !before.title || own.device || own.name || saved.pictures[key]) return raw;
    return { id: raw.id, title: before.title, port: raw.port, hidden: raw.hidden, portKey: key };
  }

  function identify(view, raw, saved, devices) {
    var own = saved.inputs[view.key] || {}, picture = saved.pictures[view.key];
    var chosen = own.device ? devices.get(own.device) : null;
    var match = null;
    if (raw.unused) {
      view.device = devices.emptyPort();
      view.name = own.name || view.port || clean(raw.title);
      view.recognised = 'empty';
      return;
    }
    if (chosen) {
      view.recognised = 'chosen';
      view.device = chosen;
      view.name = model.shortName(chosen);
    } else {
      match = devices.match(raw);
      if (match) {
        view.recognised = match.confidence === 'model' ? 'matched' : 'likely';
        view.device = devices.get(match.id);
        view.name = clean(raw.title);
        if (view.name.length <= CEC_NAME && (match.confidence === 'model' || match.confidence === 'family')) {
          view.name = match.confidence === 'model' ? model.shortName({ name: match.name || view.device.name }) : match.name || model.shortName(view.device);
        }
      }
    }
    if (!view.device) {
      // A USB drive has a name of its own, and no model worth asking for.
      view.recognised = own.name || picture ? 'chosen' : /^usb/.test(raw.id) ? 'matched' : 'unknown';
      view.device = devices.generic(raw);
      view.name = portName(raw.title) ? 'New device' : clean(raw.title);
    }
    if (own.name) view.name = own.name;
  }

  function label(view) {
    if (view.empty) return view.name === view.port ? 'Nothing plugged in' : view.port + ', nothing plugged in';
    if (view.ask) return (view.port ? view.port + ', c' : 'C') + 'hoose the device';
    return view.port + (view.shared ? ', shared' : '');
  }

  /*
   * saved: { inputs: { key: { device, name, asked } },
   *          ports: { port: { title } }, pictures: { key: { src, w, h } } }
   */
  model.inputs = function (list, saved, devices) {
    var inputs = [], extras = [], tuner = null, hidden = [], perPort = {}, used = {}, i;
    for (i = 0; i < list.length; i++) if (list[i].port && !list[i].unused) perPort[list[i].port] = (perPort[list[i].port] || 0) + 1;
    for (i = 0; i < list.length; i++) {
      var raw = list[i];
      if (raw.tuner) { if (!raw.hidden) tuner = { id: raw.id, name: raw.title }; continue; }
      if (isExtra(raw)) { if (!raw.hidden) extras.push({ id: raw.id, name: raw.title }); continue; }
      if (perPort[raw.port] === 1) raw = withName(raw, saved);
      var view = { id: raw.id, key: keyFor(raw, used), title: clean(raw.title), port: portLabel(raw), portNumber: raw.port || 0,
        empty: raw.unused === true, hidden: raw.hidden === true, shared: false };
      if (raw.portKey) view.portKey = raw.portKey;
      identify(view, raw, saved, devices);
      view.picture = !view.empty && saved.pictures[view.key] || view.device.picture;
      view.ask = view.recognised === 'unknown' && !(saved.inputs[view.key] || {}).asked;
      if (view.hidden) hidden.push(view); else inputs.push(view);
    }
    var all = inputs.concat(hidden);
    for (i = 0; i < all.length; i++) {
      all[i].shared = !all[i].empty && perPort[all[i].portNumber] > 1;
      all[i].label = label(all[i]);
    }
    return { inputs: inputs, hidden: hidden, extras: extras, tuner: tuner };
  };

  /*
   * What to remember for each port, or null when that is already saved: the
   * name of the one device on it, for when the TV forgets it.
   */
  model.ports = function (all, saved) {
    var next = {}, changed = false, k, i, v;
    for (k in saved.ports) if (saved.ports.hasOwnProperty(k)) next[k] = saved.ports[k];
    for (i = 0; i < all.length; i++) {
      v = all[i];
      if (!v.portNumber || v.shared || portName(v.title)) continue;
      if (next[v.portNumber] && next[v.portNumber].title === v.title) continue;
      next[v.portNumber] = { title: v.title };
      changed = true;
    }
    return changed ? next : null;
  };

  model.apps = function (list) {
    var apps = [], more = [], hidden = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      var view = { id: a.id, title: clean(a.title) || a.id, icon: a.icon };
      (a.hidden ? hidden : a.folder ? more : apps).push(view);
    }
    return { apps: apps, moreApps: more, hiddenApps: hidden };
  };

  model.time = function (date, clock24) {
    var h = date.getHours(), m = ('0' + date.getMinutes()).slice(-2);
    return (clock24 ? h : (h % 12 || 12)) + ':' + m;
  };

  // Where key is in a list of inputs, or -1.
  model.indexOf = function (inputs, key) {
    for (var i = 0; i < inputs.length; i++) if (inputs[i].key === key) return i;
    return -1;
  };
})();
