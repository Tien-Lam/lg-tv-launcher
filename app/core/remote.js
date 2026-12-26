/*
 * The remote's keys, as names: left, right, up, down, ok, back, and hold for OK
 * held down. The Magic Remote's wheel sends the arrows. On a computer, Enter is
 * OK and Escape or Backspace is Back.
 */
(function () {
  var Launcher = window.Launcher;
  var KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 461: 'back', 27: 'back', 8: 'back' };
  var OK = 13, HOLD_MS = 600;

  Launcher.remote = {
    start: function (send) {
      var down = false, held = false, timer = null;

      function typing() {
        var a = document.activeElement;
        return a && a.tagName === 'INPUT' ? a : null;
      }

      document.addEventListener('keydown', function (e) {
        var field = typing(), name = KEYS[e.keyCode];
        if (field) {
          if (e.keyCode === 461 || e.keyCode === 27 || e.keyCode === 38 || e.keyCode === 40) { field.blur(); e.preventDefault(); }
          return;
        }
        if (e.keyCode === OK) {
          e.preventDefault();
          // A repeat without a press here began somewhere else: in a text field, or before an app closed.
          if (down || e.repeat) return;
          down = true;
          held = false;
          timer = setTimeout(function () { held = true; send('hold'); }, HOLD_MS);
        } else if (name) {
          e.preventDefault();
          if (e.repeat && name === 'back') return;
          send(name);
        }
      });

      // OK acts as it is let go, so that holding it can mean something else.
      document.addEventListener('keyup', function (e) {
        if (e.keyCode !== OK || !down) return;
        clearTimeout(timer);
        down = false;
        if (!held && !typing()) send('ok');
      });

      Launcher.remote.reset = function () { clearTimeout(timer); down = false; };
      window.addEventListener('blur', Launcher.remote.reset);

      if (window.Glasshouse.onWheel) {
        window.Glasshouse.onWheel(function (step, direction) {
          // The shared screens are lists, which only up and down go through.
          if (direction === 'vertical' || Launcher.panelOpen()) send(step > 0 ? 'down' : 'up');
          else send(step > 0 ? 'right' : 'left');
        });
      }
    },
    reset: function () {}
  };
})();
