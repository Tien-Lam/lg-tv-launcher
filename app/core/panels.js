/* The screens every layout shares: options, the device picker, all apps and settings. */
(function () {
  var Launcher = window.Launcher;
  // Built next; until then each says so.
  function soon(name) { return function () { Launcher.api.say(name + ' is not built yet'); }; }
  Launcher.panels = { options: soon('The options menu'), picker: soon('The device picker'), apps: soon('All apps'), settings: soon('Settings') };
})();
