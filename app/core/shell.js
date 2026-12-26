/*
 * Puts it together: the stage, the layout in use, the panels over it, the clock
 * and messages. Loaded last, and starts the launcher.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, tv = Launcher.tv, model = Launcher.model;
  var stage = document.getElementById('stage');
  var registered = {}, current = null, loading = null, broken = {};
  var chosen, announced = null; // The layout saved, and the one to say is in use once it is
  var panels = [];
  var covered = false, moving = false;

  // ---- The stage: 1920x1080 design pixels, as large as fits.
  function resize() {
    var size = Math.min(window.innerWidth / 19.2, window.innerHeight / 10.8);
    document.documentElement.style.fontSize = size + 'px';
  }

  // ---- Messages
  var toast = ui.el('div', 'toast'), toastTimer = null;
  toast.setAttribute('role', 'status');
  function say(text, ms) {
    toast.textContent = text;
    ui.toggle(toast, 'on', !!text);
    clearTimeout(toastTimer);
    if (text && ms !== 0) toastTimer = setTimeout(function () { say(''); }, ms || 2200);
  }

  // ---- The clock
  var clocks = [], clockTimer = null;
  function tick() {
    var now = new Date(), text = model.time(now, tv.state.settings.clock24);
    clocks = clocks.filter(function (e) { return stage.contains(e); });
    for (var i = 0; i < clocks.length; i++) if (clocks[i].textContent !== text) clocks[i].textContent = text;
    clearTimeout(clockTimer);
    if (!covered) clockTimer = setTimeout(tick, 60000 - now.getTime() % 60000 + 50);
  }

  // ---- Darkens the screen when nobody has touched the remote for a while
  var DIM_MS = 5 * 60000;
  var dim = ui.el('div', 'dim'), dimTimer = null, dimmed = false, used = false;
  function setDim(now) { dimmed = now; ui.toggle(dim, 'on', now); }
  function watch() {
    clearTimeout(dimTimer);
    used = false;
    if (!covered) dimTimer = setTimeout(function () { if (used) watch(); else setDim(true); }, DIM_MS);
  }
  // Runs on every move of the pointer, so it only notes that. It darkens 5 to 10 minutes after the last one.
  function wake() {
    used = true;
    if (dimmed) { setDim(false); watch(); }
  }

  // ---- What layouts and panels can do
  function opening(kind, item, name) {
    say((kind === 'input' ? 'Switching to ' : 'Opening ') + name);
    tv.open(kind, item, function (err) { if (err) say('Couldn’t open ' + name + '. ' + err.message, 5000); });
  }

  var api = Launcher.api = {
    open: function (input) {
      if (input.empty) return say('Nothing is plugged into ' + input.port);
      if (input.ask) return api.chooseDevice(input);
      opening('input', input, input.name);
    },
    // Switches without asking what an unknown device is.
    switchTo: function (input) { opening('input', input, input.recognised === 'unknown' ? input.port || input.name : input.name); },
    openApp: function (app) { opening('app', app, app.title); },
    openExtra: function (extra) { opening('extra', extra, extra.name); },
    openLiveTv: function () { opening('livetv', null, 'Live TV'); },
    lgHome: function () { opening('lghome', null, 'LG Home'); },
    showApps: function () { Launcher.panels.apps(); },
    showSettings: function () { Launcher.panels.settings(); },
    showOptions: function (input) { Launcher.panels.options(input); },
    chooseDevice: function (input) { Launcher.panels.picker(input); },
    // Keeps an element showing the time for as long as it is on the page.
    clock: function (e) { clocks.push(e); e.textContent = model.time(new Date(), tv.state.settings.clock24); return e; },
    say: say,
    // For what usually shows at once: says so if it is still waiting() a moment later.
    sayLate: function (text, waiting) { setTimeout(function () { if (waiting()) say(text, 10000); }, 300); }
  };

  // ---- Panels: { el, key(name), update(state), close() }, only el needed.
  Launcher.openPanel = function (panel) {
    panels.push(panel);
    stage.insertBefore(panel.el, toast);
    if (panel.update) panel.update(tv.state);
    return panel;
  };
  Launcher.panelOpen = function () { return panels.length > 0; };
  Launcher.closePanel = function (panel) {
    var at = panel ? panels.indexOf(panel) : panels.length - 1;
    // Anything opened from it goes with it.
    while (at >= 0 && panels.length > at) {
      var p = panels.pop();
      if (p.close) p.close();
      stage.removeChild(p.el);
    }
  };

  function updatePanels() {
    for (var i = 0; i < panels.length; i++) if (panels[i].update) panels[i].update(tv.state);
  }

  // ---- Layouts
  Launcher.addLayout = function (id, create) { registered[id] = create; };

  function find(id) {
    for (var i = 0; i < Launcher.LAYOUTS.length; i++) if (Launcher.LAYOUTS[i].id === id) return Launcher.LAYOUTS[i];
    return null;
  }

  // For trying out one that is not ready: ?layout=four-doors
  var tried = /[?&]layout=([a-z-]+)/.exec(location.search);

  // The layout chosen, or if it will not load the one on screen, the default or any other. Null when none will.
  function wanted() {
    var layout = tried ? find(tried[1]) : find(tv.state.settings.layout), i;
    if (layout && (layout.ready || tried)) {
      if (!broken[layout.id]) return layout.id;
      if (working()) return current.id;
    }
    if (!broken[Launcher.DEFAULT_LAYOUT]) return Launcher.DEFAULT_LAYOUT;
    for (i = 0; i < Launcher.LAYOUTS.length; i++) if (Launcher.LAYOUTS[i].ready && !broken[Launcher.LAYOUTS[i].id]) return Launcher.LAYOUTS[i].id;
    return null;
  }

  function working() { return !!(current && current.layout.update); }

  function call(name, a, b) {
    if (current && current.layout[name]) return current.layout[name](a, b);
  }

  // While an input is moved on the layout itself, not from Settings, the layout says past what.
  Launcher.moving = function (now) {
    now = now && panels.length === 1;
    if (now === moving) return;
    moving = now;
    call('moving', now);
  };
  Launcher.beside = function (input, by) { return moving ? call('beside', input, by) : null; };

  function drop() {
    if (!current) return;
    call('destroy');
    stage.removeChild(current.root);
    document.head.removeChild(current.style);
    ui.toggle(stage, 'layout-' + current.id, false);
    current = null;
  }

  // Not tried again until a layout is chosen.
  function failed(id, err) {
    loading = null;
    if (window.console) console.error('Layout ' + id + ' failed', err);
    broken[id] = true;
    announced = null;
    if (!wanted()) return say('No layout could be loaded. Hold Home for LG’s Home.', 0);
    say('That layout could not be loaded', 5000);
    useLayout();
  }

  // Only the layout in use is loaded: its style and script are fetched here.
  function useLayout() {
    var id = wanted();
    if (!id || loading && loading.id === id) return;
    if (working() && current.id === id) { loading = null; return; } // Anything on its way is no longer wanted
    var load = loading = { id: id }; // Not the id alone: the same one can be chosen again meanwhile
    var style = ui.el('link'), base = 'layouts/' + id + '/', waiting = 2;
    function ready() {
      if (loading !== load && style.parentNode) document.head.removeChild(style); // Another was chosen meanwhile
      if (--waiting || loading !== load) return;
      drop();
      loading = null;
      var root = ui.el('div', 'layout');
      stage.insertBefore(root, stage.firstChild);
      ui.toggle(stage, 'layout-' + id, true);
      current = { id: id, root: root, style: style, layout: {} };
      try {
        current.layout = registered[id](root, api);
        call('update', tv.state);
        if (covered) call('covered', true);
        if (moving) call('moving', true);
        // Names are measured to fit, so again once the typeface is there.
        ui.whenFontsLoad(function () { if (current && current.root === root) call('update', tv.state); });
      } catch (e) {
        current.layout = {};
        return failed(id, e);
      }
      if (/^No layout/.test(toast.textContent)) say('');
      announce();
      updatePanels(); // Settings says which layout is in use.
    }
    function broke() {
      if (style.parentNode) document.head.removeChild(style);
      if (loading === load) failed(id, new Error('Missing file'));
    }
    style.rel = 'stylesheet';
    style.onload = ready;
    style.onerror = broke;
    style.href = base + 'layout.css';
    document.head.appendChild(style);
    if (registered[id]) return ready();
    var script = ui.el('script');
    script.onload = ready;
    script.onerror = broke;
    script.src = base + 'layout.js';
    document.head.appendChild(script);
  }

  Launcher.layoutInUse = function () { return current && current.id; };
  function announce() {
    if (loading || !current || current.id !== announced) return;
    say(find(announced).name + ' is in use');
    announced = null;
  }
  Launcher.chooseLayout = function (id, cb) {
    tried = null;
    broken = {};
    announced = id;
    tv.setSetting('layout', id, function (err) {
      if (err && announced === id) announced = null;
      if (cb) cb(err);
    });
    announce();
    if (announced) api.sayLate('Loading ' + find(id).name + '…', function () { return announced === id; });
  };

  // ---- Events
  // The wheel, one step on or back.
  Launcher.wheel = function (by) {
    if (panels.length) return key(by > 0 ? 'down' : 'up'); // Lists, which only up and down go through.
    wake();
    if (current && current.layout.wheel) call('wheel', by); else key(by > 0 ? 'right' : 'left');
  };

  function key(name) {
    wake();
    var top = panels[panels.length - 1];
    if (!top) return call('key', name);
    if (top.key && top.key(name)) return;
    if (name === 'back') Launcher.closePanel();
  }

  function home() {
    pressed = new Date().getTime();
    saver = false;
    onCovered(false);
    wake();
    Launcher.closePanel(panels[0]);
    call('home');
  }

  function update(state) {
    if (/^Waiting/.test(toast.textContent)) say('');
    // With nothing on screen, all of them are tried again.
    if (state.settings.layout !== chosen || !wanted()) { chosen = state.settings.layout; broken = {}; }
    useLayout();
    call('update', state);
    updatePanels();
    tick();
  }

  function onCovered(now) {
    if (now === covered) return;
    covered = now;
    ui.toggle(document.documentElement, 'covered', now);
    call('covered', now);
    if (now) Launcher.remote.reset(); // The key held as it comes back is meant for the launcher.
    setDim(false);
    watch();
    if (now) { clearTimeout(clockTimer); say(''); } else { tick(); tv.refresh(); }
  }

  /*
   * Glasshouse says up to five seconds late that the launcher is back, so a key,
   * the pointer or Home says it first. The key that ends the screen saver only wakes the screen.
   */
  var saver = false, pressed = 0;
  function onUse(e) {
    var waking = saver;
    pressed = new Date().getTime();
    saver = false;
    onCovered(false);
    if (waking && e.type === 'keydown') { e.preventDefault(); e.stopPropagation(); }
  }
  function onBeat(view) {
    // An answer from before the last press still says it is covered.
    if (Math.abs(new Date().getTime() - pressed) < 4000) return;
    saver = view.saver;
    onCovered(view.covered || document.hidden);
  }

  if (location.hash === '#pictures' && window.Glasshouse) return Launcher.pictures.page();

  window.addEventListener('resize', resize);
  resize();
  stage.appendChild(toast);
  stage.appendChild(dim);
  ['keydown', 'mousemove', 'mousedown', 'touchstart'].forEach(function (name) { document.addEventListener(name, onUse, true); document.addEventListener(name, wake, true); });
  watch();
  if (!window.Glasshouse) {
    return say('Open this page through Glasshouse, or run the stand-in with: npm start', 0);
  }
  setTimeout(function () { if (!tv.state.ready) say('Waiting for Glasshouse…', 0); }, 1500);
  Launcher.remote.start(key);
  window.Glasshouse.onHome(home);
  window.Glasshouse.onCovered(onCovered);
  if (window.Glasshouse.onBeat) window.Glasshouse.onBeat(onBeat);
  // Where Glasshouse stands in for LG's Home, only this tells of an app or input in front.
  document.addEventListener('visibilitychange', function () { onCovered(document.hidden); });
  tv.start(update);
})();
