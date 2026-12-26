# Adding a layout

A layout is one way of drawing the launcher. It draws the inputs and apps it is given and moves focus. Reading the TV, matching devices, saving, the options menu, the device picker, All apps, Settings and messages are shared, so a layout never does them itself.

[`app/layouts/side-menu/`](../app/layouts/side-menu/) is a complete one to copy.

## Steps

1. Make `app/layouts/<id>/` with `layout.js` and `layout.css`. Add its id and name to [`app/layouts/index.js`](../app/layouts/index.js).
2. Work on it with `npm start` and `?layout=<id>`, which shows it before it is ready.
3. When it is done, set `ready: true` in `app/layouts/index.js` and add its option to `layout` in `app/launcher.json`. Settings and the Glasshouse dashboard then offer it, and `npm test` runs it on every stand-in TV.
4. Add `preview.webp`, a 640x360 picture of it for Settings, made with drawings only, never photos.

Everything a layout needs, fonts included, lives in its own folder, so two people can build layouts at once. If one needs a change in `app/core/`, make that a small pull request of its own.

## The script

```js
(function () {
  var ui = window.Launcher.ui;

  window.Launcher.addLayout('four-doors', function (root, api) {
    // root is an empty element that fills the screen. Build in it.
    root.className += ' four-doors';
    api.clock(ui.el('div', 'time', null, root));

    return {
      update: function (state) {},   // draw this. Called at the start and after any change
      key: function (name) {},       // left, right, up, down, ok, hold or back
      wheel: function (by) {},       // the wheel, 1 on or -1 back, through everything. Without it, right and left
      home: function () {},          // Home was pressed: go back to the first screen
      covered: function (now) {},    // an app is over the launcher (true) or gone (false)
      moving: function (now) {},     // the owner starts (true) or stops moving an input
      beside: function (input, by) {}, // what to move it past: by is -1 for left, 1 for right
      destroy: function () {}        // another layout was chosen
    };
  });
})();
```

`update` and `key` are needed; leave out any other with nothing to do. `root` and the stylesheet are removed for you. Use `destroy` for what is outside `root`, such as timers.

## What it must do

- **Inputs come first.** Focus starts on the input whose `key` is `state.last`, or the first. `home` goes back there.
- **Every press shows while an input is moved.** It goes past the input before or after it in `state.inputs`. Where your layout shows another one beside it, answer that one from `beside`, or the input itself where it can go no further. Neither `moving` nor `beside` is called for a move made in Settings.
- **`ok` calls `api.open(input)`** for every input, also unknown and empty ones, which it handles. `hold` calls `api.showOptions(input)`.
- **Keep focus by `key`, not position.** `update` can come at any moment with inputs added, gone or moved.
- **Handle any list:** no inputs, one, more than four, several sharing a port, empty ports and unknown devices.
- **Reach everything with arrows and OK:** `api.showApps`, `api.showSettings`, `api.lgHome`, and `api.openLiveTv` when `state.liveTv` is true. All apps has the last three, so one way to All apps and one to Settings is enough.
- **Stop when covered.** CSS transitions and animations stop by themselves. Stop timers and `requestAnimationFrame` in `covered`.
- **Leave unhandled keys alone.** While a shared screen is open, its keys do not reach the layout.

## State

| Field | What it is |
| --- | --- |
| `inputs` | What to draw, in the owner's order. Hidden ones are already out |
| `apps`, `moreApps` | `{ id, title, icon }`, in the owner's order. `moreApps` are those put in More apps |
| `liveTv` | Whether there are channels to watch |
| `last` | The `key` of the last input opened, or `null` |
| `history` | What was opened, oldest first, up to 300: `{ kind: 'input' or 'app', key, at }`. `key` is an input's `key` or an app's `id`; `at` is milliseconds since 1970. Only what was opened in the launcher |
| `extras`, `hiddenInputs`, `hiddenApps`, `settings` | For the shared screens |

An input:

| Field | What it is |
| --- | --- |
| `key` | Its lasting identity. `id` is Glasshouse's, and can change |
| `name` | What to call it |
| `label` | The line under the name: "HDMI 2, shared", "HDMI 4, choose the device", "Nothing plugged in" |
| `picture` | `{ src, w, h }`: the owner's own, or the device's |
| `device` | The [device](DEVICES.md), for `logo`, `accent` and `size`. Never `null`, though those can be |
| `port`, `portNumber` | "HDMI 2" and 2. `portNumber` is 0 for USB and AV |
| `shared` | Whether something else is on the same port |
| `empty` | Whether nothing is plugged in |
| `ask` | Whether `api.open` will ask what it is first |
| `recognised` | `chosen` by the owner, `matched` to a model, `likely`, `unknown` or `empty` |

Treat the state as read-only.

## Calls

`api`: `open(input)`, `showOptions(input)`, `chooseDevice(input)`, `openApp(app)`, `openLiveTv()`, `lgHome()`, `showApps()`, `showSettings()`, `say(text)` for a short message, `sayLate(text, waiting)` for one that shows only if `waiting()` is still true a moment later, and `clock(element)`, which keeps the time in an element.

`Launcher.ui`:

- `el(tag, class, text, parent)`, `clear(el)`, `toggle(el, class, on)`
- `px(n)`: design pixels as a CSS length. `place(el, { left, top, width, height })` sets several
- `words(el, name)` writes a name that never breaks inside a word. `shorten(el, input)` leaves out the maker where the name does not fit on its line. `fitName(el, sizes, tooTall)` gives a large name the first size that fits
- `whenFontsLoad(cb)`: measure again then. The launcher itself calls `update` once more
- `picture(picture, w, h)`: an `<img>` as large as fits
- `logo(logo, w, h)`: the logo in the current text colour, or `null`
- `slide(el, transform)`: scrolls a row or page, at once while a key is held
- `inSight(first, at, fit, count)`: which of a row's things comes first so that `at` shows, moving no more than needed. Don't scroll for a pointer: what it is on would leave from under it
- `icon(name, size)`: `tv`, `apps`, `home` or `settings`. `appIcon(app, size)`
- `grid(box, height, on)` and `gridRows(list, options)`: a scrolling page of rows, which the shared screens use. See [`app/core/grid.js`](../app/core/grid.js)
- `pointer(el, { focus, ok, hold })`: makes an element work with the Magic Remote, a mouse and touch

`Launcher.model.indexOf(inputs, key)` finds an input by its key.

The options menu can be coloured to match: style `.layout-<id> .options .card` and `.options .row.focus`, as Side menu does. While an input is being moved it is a bar along the top; give `.options.moving .card` its own `background` and `color`, and another place if it covers your inputs. The full screens look the same in every layout.

## Drawing

- **Design at 1920x1080** and write sizes in `rem`: 1rem is 100 design pixels, so 35px is `.35rem`. It then fits a 1280x720 TV too.
- Keep text and tiles 20 pixels or more from the edges, and text 26 pixels or larger.
- Start each CSS rule with the layout's own class. Restyle messages with `.layout-<id> .toast`.
- ES5 only, and no CSS grid, `gap`, custom properties, `inset`, `aspect-ratio` or `clamp()`. Use flexbox or absolute positions. `npm test` checks.
- Move things with `transform` and `opacity`, and keep to a few pictures at a time: memory on a TV is short.
