/*
 * A placeholder for the device library, with its calls and a handful of devices.
 * docs/DEVICES.md describes the calls.
 */
(function () {
  var CATEGORIES = [{ id: 'consoles', name: 'Game consoles' }, { id: 'streaming', name: 'Streaming' }, { id: 'players', name: 'Disc players' }];
  function device(id, name, brand, category, accent) {
    return { id: id, name: name, brand: brand, category: category, year: null, accent: accent, logo: null,
      picture: { src: 'devices/generic.svg', w: 400, h: 200, kind: 'generic' }, size: null };
  }
  var DEVICES = [
    device('playstation-5', 'PlayStation 5', 'Sony', 'consoles', '#0070d1'),
    device('nintendo-switch-2', 'Nintendo Switch 2', 'Nintendo', 'consoles', '#e60012'),
    device('xbox-series-x', 'Xbox Series X', 'Microsoft', 'consoles', '#107c10'),
    device('apple-tv-4k-3rd-generation', 'Apple TV 4K', 'Apple', 'streaming', '#555555'),
    device('panasonic-dp-ub820', 'Panasonic UB820', 'Panasonic', 'players', '#0041c0')
  ];
  var NAMES = [[/playstation|ps5/i, 0], [/switch/i, 1], [/xbox/i, 2], [/apple/i, 3], [/ub820|panasonic/i, 4]];
  function get(id) {
    for (var i = 0; i < DEVICES.length; i++) if (DEVICES[i].id === id) return DEVICES[i];
    return null;
  }
  window.LauncherDevices = {
    match: function (input) {
      for (var i = 0; i < NAMES.length; i++) {
        var d = DEVICES[NAMES[i][1]];
        if (NAMES[i][0].test(input.title)) return { id: d.id, name: d.name, confidence: 'family' };
      }
      return null;
    },
    get: get,
    categories: function () { return CATEGORIES; },
    list: function (category) { return DEVICES.filter(function (d) { return d.category === category; }); },
    suggest: function () { return DEVICES.slice(0, 6); },
    search: function (text) { return DEVICES.filter(function (d) { return d.name.toLowerCase().indexOf(String(text).toLowerCase()) !== -1; }); },
    generic: function () { return device(null, 'Device', '', null, '#6b7280'); },
    emptyPort: function () { return device(null, 'Empty port', '', null, '#6b7280'); }
  };
})();
