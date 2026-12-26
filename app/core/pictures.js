/*
 * The owner's own pictures. They are picked on a phone or computer, where this
 * page opened with #pictures is a plain list of the inputs, and made small enough
 * for the 256 KB a launcher can save.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui, el = ui.el;
  var WIDTH = 480, HEIGHT = 320, MOST = 30000;

  // As small a data: address as looks fine. WebP keeps a clear background; without it, JPEG on white.
  function shrink(img) {
    var size = ui.fit({ w: img.naturalWidth, h: img.naturalHeight }, WIDTH, HEIGHT);
    var r = Math.min(1, size.w / img.naturalWidth), w = Math.max(1, Math.round(img.naturalWidth * r)), h = Math.max(1, Math.round(img.naturalHeight * r));
    var src, quality, scale = 1, canvas, g, type;
    do {
      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      g = canvas.getContext('2d');
      type = 'image/webp';
      if (canvas.toDataURL(type).indexOf('data:image/webp') !== 0) {
        type = 'image/jpeg';
        g.fillStyle = '#fff';
        g.fillRect(0, 0, canvas.width, canvas.height);
      }
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (quality = 0.85; quality > 0.3; quality -= 0.15) {
        src = canvas.toDataURL(type, quality);
        if (src.length <= MOST) return { src: src, w: canvas.width, h: canvas.height };
      }
      scale *= 0.75;
    } while (scale > 0.2);
    return { src: src, w: canvas.width, h: canvas.height };
  }

  Launcher.pictures = {
    // Asks for a picture file: cb(err, { src, w, h }).
    pick: function (cb) {
      var field = el('input');
      field.type = 'file';
      field.accept = 'image/*';
      field.style.display = 'none';
      document.body.appendChild(field);
      field.onchange = function () {
        var file = field.files[0];
        document.body.removeChild(field);
        if (!file) return;
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () {
          if (!img.naturalWidth || !img.naturalHeight) return img.onerror(); // A drawing that gives no size
          var small = shrink(img);
          URL.revokeObjectURL(url);
          cb(null, small);
        };
        img.onerror = function () { URL.revokeObjectURL(url); cb(new Error('That file is not a picture this browser can read')); };
        img.src = url;
      };
      field.click();
    },

    // The page for a phone or computer.
    page: function () {
      var tv = Launcher.tv;
      document.documentElement.className += ' pictures-page';
      var root = el('div', 'pictures', null, document.body);
      el('h1', '', 'Pictures for your inputs', root);
      var status = el('p', '', 'Reading the TV’s inputs…', root);
      status.setAttribute('role', 'status');
      var list = el('div', '', null, root), slow = setTimeout(function () {
        status.textContent = 'The TV is not answering. If the Glasshouse dashboard asks for a token, this page works only on the TV itself.';
      }, 8000);

      // Always in sight, as the list can be longer than the screen.
      var result = el('div', 'result', null, root);
      result.setAttribute('role', 'status');
      function tell(text) { result.textContent = text; result.style.display = 'block'; }
      function saved(text) { return function (err) { tell(err ? 'That could not be saved. ' + err.message : text); }; }

      tv.start(function (state) {
        clearTimeout(slow);
        if (/^(Reading|The TV)/.test(status.textContent)) status.textContent = 'Choose a picture here. Then on the TV, open My own picture for that input and press OK on “Show the picture I picked”. There is room for about eight.';
        ui.clear(list);
        state.inputs.concat(state.hiddenInputs).forEach(function (input) {
          if (input.empty) return;
          var item = el('div', 'picture-item', null, list), shot = el('div', 'shot', null, item);
          var img = el('img', '', null, shot);
          img.alt = '';
          Launcher.ui.show(img, input.picture);
          var words = el('div', 'words', null, item);
          el('strong', '', input.name, words);
          el('span', '', input.port, words);
          var choose = el('button', '', 'Choose', item);
          choose.setAttribute('aria-label', 'Choose a picture for ' + input.name);
          choose.onclick = function () {
            Launcher.pictures.pick(function (err, picture) {
              if (err) return tell(err.message);
              tv.setPicture(input, picture, saved('Saved the picture for ' + input.name + '.'));
            });
          };
          if (!tv.hasPicture(input)) return;
          var remove = el('button', '', 'Remove', item);
          remove.setAttribute('aria-label', 'Remove your picture for ' + input.name);
          remove.onclick = function () { tv.setPicture(input, null, saved('Removed your picture for ' + input.name + '.')); };
        });
        // They still take up room.
        tv.sparePictures().forEach(function (spare) {
          var item = el('div', 'picture-item', null, list), img = el('img', '', null, el('div', 'shot', null, item));
          img.alt = '';
          img.src = spare.picture.src;
          var words = el('div', 'words', null, item), remove = el('button', '', 'Remove', item);
          el('strong', '', spare.name, words);
          el('span', '', (spare.port ? spare.port + ', n' : 'N') + 'ot plugged in now', words);
          remove.setAttribute('aria-label', 'Remove your picture for ' + spare.name);
          remove.onclick = function () { tv.setPicture(spare, null, saved('Removed your picture for ' + spare.name + '.')); };
        });
      });
    }
  };
})();
