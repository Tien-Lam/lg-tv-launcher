/*
 * The layouts, in the order Settings shows them. One is offered once `ready` is
 * true; its option then belongs in launcher.json too (a test checks).
 */
(function () {
  window.Launcher.LAYOUTS = [
    { id: 'shelf', name: 'The shelf', ready: false },

    { id: 'one-at-a-time', name: 'One at a time', ready: false },

    { id: 'four-doors', name: 'Four doors', ready: false },

    { id: 'right-now', name: 'Right now', ready: false },

    { id: 'side-menu', name: 'Side menu', ready: true }
  ];
  window.Launcher.DEFAULT_LAYOUT = 'side-menu';
})();
