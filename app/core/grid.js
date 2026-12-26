/*
 * A scrolling page of things in rows, moved through with the arrows. The shared
 * screens are made of these; a layout may use one too.
 */
(function () {
  var Launcher = window.Launcher;
  var ui = Launcher.ui;

  /*
   * box: the element it scrolls in. height: its height in design pixels.
   * on.leave(name): an arrow pressed at the edge; answer true if it was used.
   */
  ui.grid = function (box, height, on) {
    on = on || {};
    var rows = [], r = 0, c = 0, active = true, top = 0;
    var page = ui.el('div', 'grid-page', null, box);

    function cell() { return rows[r] && rows[r].cells[c]; }
    function middle(x) { return x.left + x.width / 2; }

    // The cell of a row nearest above or below another.
    function nearest(row, to) {
      var best = 0;
      for (var i = 1; i < row.cells.length; i++) {
        if (Math.abs(middle(row.cells[i]) - to) < Math.abs(middle(row.cells[best]) - to)) best = i;
      }
      return best;
    }

    // Pictures are drawn only for rows on or near the screen, to save memory.
    function fill() {
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i], near = row.top + row.height > top - height / 2 && row.top < top + height * 1.5;
        if (near === row.filled) continue;
        row.filled = near;
        for (var j = 0; j < row.cells.length; j++) {
          var x = row.cells[j];
          if (!x.draw) continue;
          ui.clear(x.el);
          if (near) x.draw(x.el);
        }
      }
    }

    function show() {
      for (var i = 0; i < rows.length; i++) {
        for (var j = 0; j < rows[i].cells.length; j++) {
          var here = i === r && j === c;
          ui.toggle(rows[i].cells[j].el, 'focus', active && here);
          ui.toggle(rows[i].cells[j].el, 'open', !active && here);
        }
      }
      var row = rows[r];
      if (row) {
        var end = rows[rows.length - 1].top + rows[rows.length - 1].height;
        // Headings above the first row come back into view with it.
        if (r === 0) top = 0;
        else if (row.top - (row.lead || 0) < top) top = row.top - (row.lead || 0);
        else if (row.top + row.height > top + height) top = row.top + row.height - height;
        top = Math.max(0, Math.min(top, end - height));
      } else top = 0;
      ui.slide(page, 'translateY(' + ui.px(-top) + ')');
      fill();
    }

    var grid = {
      /*
       * rows: [{ top, height, lead, cells: [{ left, width, cls, id, draw(el), ok, hold }] }]
       * With keepPlace, focus follows the cell with the same id, or keeps its row and column.
       * lead is the room above a row for its heading. extra(page) draws what takes no focus.
       */
      set: function (next, extra, keepPlace) {
        var was = keepPlace && cell() && cell().id;
        ui.clear(page);
        rows = next.filter(function (row) { return row.cells.length; });
        if (!keepPlace) { r = 0; c = 0; top = 0; }
        r = Math.max(0, Math.min(r, rows.length - 1));
        if (rows[r]) c = Math.min(c, rows[r].cells.length - 1);
        rows.forEach(function (row, i) {
          row.cells.forEach(function (x, j) { if (was && x.id === was) { r = i; c = j; } });
        });
        if (extra) extra(page);
        rows.forEach(function (row, i) {
          row.filled = false;
          row.cells.forEach(function (x, j) {
            x.el = ui.el('div', 'cell ' + (x.cls || ''), null, page);
            ui.place(x.el, { left: x.left, top: row.top, width: x.width, height: row.height });
            ui.pointer(x.el, {
              focus: function () { if (on.focus) on.focus(); grid.to(i, j); },
              ok: x.ok, hold: x.hold
            });
          });
        });
        show();
      },
      to: function (row, col) { r = row; c = col; show(); },
      active: function (now) { active = now; show(); },
      empty: function () { return !rows.length; },
      row: function () { return r; },
      key: function (name) {
        var x = cell();
        if (!x) return on.leave ? !!on.leave(name) : false;
        // Held a little long, OK is still OK where holding means nothing.
        if (name === 'ok' || name === 'hold') { if (x[name] || x.ok) (x[name] || x.ok)(); return true; }
        if (name === 'left' && c > 0) c--;
        else if (name === 'right' && c < rows[r].cells.length - 1) c++;
        else if (name === 'up' && r > 0) { r--; c = nearest(rows[r], middle(x)); }
        else if (name === 'down' && r < rows.length - 1) { r++; c = nearest(rows[r], middle(x)); }
        else return on.leave ? !!on.leave(name) : false;
        show();
        return true;
      }
    };
    return grid;
  };

  // Rows of equal cells: list is cut into cols, from top, each width by height with gap between.
  ui.gridRows = function (list, o) {
    var rows = [], left = o.left || 0;
    for (var i = 0; i < list.length; i++) {
      var at = Math.floor(i / o.cols);
      if (!rows[at]) rows[at] = { top: o.top + at * (o.height + o.gap), height: o.height, lead: at ? 0 : o.lead || 0, cells: [] };
      var x = o.cell(list[i], i);
      x.left = left + (i % o.cols) * (o.width + o.gapX);
      x.width = o.width;
      rows[at].cells.push(x);
    }
    return rows;
  };
})();
