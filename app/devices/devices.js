/*
 * The device library: turns the name a TV gives an input into a device with a
 * picture, logo and colour, and lists devices for choosing one by hand.
 * docs/devices.md describes the calls. Written for Chromium 38 (webOS 3).
 */
(function () {
  'use strict';

  var data = window.LauncherDeviceData;
  var photos = window.LauncherDevicePhotos || {};
  var BASE = 'devices/';
  var NEUTRAL = '#8a93a3';
  var MAX_SUGGESTIONS = 6;
  var POPULAR = ['playstation-5-slim-disc', 'xbox-series-x', 'nintendo-switch-2',
    'apple-tv-4k-3rd-generation', 'fire-tv-stick-4k-plus-2nd-generation-4k-renamed', 'windows-pc'];

  // CEC names hold 14 characters, so a name this long may have lost its end.
  var CUT_FROM = 12;
  var CUT_MIN = 8;

  var byId = {};
  var i;
  for (i = 0; i < data.devices.length; i++) byId[data.devices[i].id] = data.devices[i];

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  // "PlayStation®5" to { text: 'playstation5', edges: { 0, 4, 11, 12 } }: the
  // letters and digits alone, and where words begin and end among them.
  function squash(title) {
    var s = String(title || '');
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    var words = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
      .replace(/\+/g, ' plus ').split(/[^a-z0-9]+/);
    var out = { text: '', edges: { 0: true } };
    for (var w = 0; w < words.length; w++) {
      out.text += words[w];
      out.edges[out.text.length] = true;
    }
    return out;
  }

  function contains(squashed, name) {
    var at = squashed.text.indexOf(name);
    while (at !== -1) {
      if (squashed.edges[at] && squashed.edges[at + name.length]) return true;
      at = squashed.text.indexOf(name, at + 1);
    }
    return false;
  }

  // How much of `name` the end of the title holds, where the title was cut off
  // partway through it: "NintendoSwitc".
  function cutLength(squashed, name) {
    for (var at = 0; at <= squashed.text.length - CUT_MIN; at++) {
      var rest = squashed.text.length - at;
      if (squashed.edges[at] && rest < name.length && name.lastIndexOf(squashed.text.slice(at), 0) === 0) return rest;
    }
    return 0;
  }

  // The longest known name in the title, and of names equally long the shortest.
  function findName(title) {
    var squashed = squash(title);
    var mayBeCut = String(title).length >= CUT_FROM;
    var best = null;
    var bestLength = 0;
    for (var n = 0; n < data.names.length; n++) {
      var entry = data.names[n];
      var length = 0;
      if (entry.whole ? squashed.text === entry.name : contains(squashed, entry.name)) {
        length = entry.name.length;
      } else if (mayBeCut && !entry.whole) {
        length = cutLength(squashed, entry.name);
      }
      if (length > bestLength || (length && length === bestLength && entry.name.length < best.name.length)) {
        best = entry;
        bestLength = length;
      }
    }
    return best;
  }

  function findPattern(title) {
    var text = squash(title).text;
    for (var p = 0; p < data.patterns.length; p++) {
      if (new RegExp(data.patterns[p].pattern).test(text)) return data.patterns[p];
    }
    return null;
  }

  function clean(title) {
    return String(title || '').replace(/^\s+|\s+$/g, '');
  }

  function findOne(title) {
    var entry = findName(title);
    if (entry && (entry.confidence === 'model' || entry.confidence === 'family')) return entry;
    var pattern = findPattern(title);
    if (pattern) return { ids: pattern.ids, confidence: 'family', shown: clean(title) };
    return entry;
  }

  // "Apple TV (HDMI2)": the port says nothing about the device
  function withoutPort(title) {
    return clean(clean(title).replace(/\(?\bhdmi[\s_-]*\d\b\)?/ig, ' '));
  }

  function find(title) {
    var text = withoutPort(title);
    if (!text) return null;
    // "STEREO 70s / PlayStation 5": a device behind a receiver, named last
    var parts = text.split(' / ');
    return (parts.length > 1 && findOne(parts[parts.length - 1])) || findOne(text);
  }

  function logoOf(slug) {
    return slug ? data.logos[slug] : null;
  }

  function drawing(file) {
    var d = data.drawings[file];
    return { src: BASE + 'drawings/' + file, w: d.w, h: d.h, kind: d.generic ? 'generic' : 'drawing' };
  }

  function pictureOf(d) {
    if (!has(photos, d.id)) return drawing(d.drawing);
    return { src: BASE + 'photos/' + d.id + '.webp', w: photos[d.id][0], h: photos[d.id][1], kind: 'photo' };
  }

  function get(id) {
    if (!has(byId, id)) return null;
    var d = byId[id];
    return {
      id: d.id, name: d.name, brand: d.brand, category: d.category, year: d.year, accent: d.accent,
      logo: logoOf(d.logo), picture: pictureOf(d), size: d.size || null
    };
  }

  function getAll(ids) {
    var out = [];
    for (var n = 0; n < ids.length; n++) out.push(get(ids[n]));
    return out;
  }

  // Commonest first, and in the order of the list where equally common.
  function pick(test) {
    var ids = [];
    for (var priority = 1; priority <= 3; priority++) {
      for (var n = 0; n < data.devices.length; n++) {
        var d = data.devices[n];
        if (d.priority === priority && test(d)) ids.push(d.id);
      }
    }
    return ids;
  }

  function match(input) {
    if (!input || input.tuner) return null;
    var found = find(input.title);
    if (!found) return null;
    var id = found.ids[0];
    var name = found.shown || (found.confidence === 'model' ? byId[id].name : clean(input.title));
    return { id: id, confidence: found.confidence, name: name };
  }

  function searchIds(text) {
    var words = String(text || '').split(/\s+/);
    var wanted = [];
    for (var w = 0; w < words.length; w++) {
      var word = squash(words[w]).text;
      if (word) wanted.push(word);
    }
    if (!wanted.length) return [];
    return pick(function (d) {
      var hay = squash(d.brand + ' ' + d.name).text;
      for (var n = 0; n < wanted.length; n++) if (hay.indexOf(wanted[n]) === -1) return false;
      return true;
    });
  }

  function suggest(title) {
    var found = find(title);
    var ids = (found ? found.ids : []).concat(searchIds(withoutPort(title)), POPULAR);
    var out = [];
    for (var n = 0; n < ids.length && out.length < MAX_SUGGESTIONS; n++) {
      if (out.indexOf(ids[n]) === -1) out.push(ids[n]);
    }
    return getAll(out);
  }

  function blank(input, file) {
    var name = clean(input && input.title) || (input && input.port ? 'HDMI ' + input.port : 'Input');
    return {
      id: null, name: name, brand: null, category: null, year: null, accent: NEUTRAL,
      logo: null, picture: drawing(file), size: null
    };
  }

  window.LauncherDevices = {
    match: match,
    get: get,
    categories: function () { return data.categories.slice(); },
    list: function (categoryId) {
      return getAll(pick(function (d) { return d.category === categoryId; }));
    },
    search: function (text) { return getAll(searchIds(text)); },
    suggest: suggest,
    generic: function (input) { return blank(input, data.unknown); },
    emptyPort: function (input) { return blank(input, data.emptyPort); }
  };
})();
