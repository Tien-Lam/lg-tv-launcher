# Device library

Turns the name a TV gives an input into a device with a picture, logo and colour, and lists devices for choosing one by hand.

## Using it

Load the three scripts in this order, then use `window.LauncherDevices`. Every call answers straight away.

```html
<script src="devices/photos.js"></script>
<script src="devices/data.js"></script>
<script src="devices/devices.js"></script>
```

| Call | Answers |
| --- | --- |
| `match(input)` | `{ id, confidence, name }`, or null if the name says nothing. `input` is one from `Glasshouse.catalogue()` |
| `get(id)` | The device, or null |
| `categories()` | `[{ id, name }]` in the order to show them |
| `list(categoryId)` | Its devices, commonest first |
| `suggest(title)` | Six devices to offer first when choosing by hand |
| `search(text)` | Devices whose brand and name hold every word |
| `generic(input)` | A stand-in device with `id` null, for an input nothing matches |
| `emptyPort(input)` | The same, for a port with nothing plugged in |

A device is `{ id, name, brand, category, year, accent, logo, picture, size }`:

- `accent`: a `#rrggbb` colour that shows up on a dark screen.
- `logo`: null, or `{ path, viewBox }`, one path to fill with any colour.
- `picture`: `{ src, w, h, kind }`, never null. `kind` is `photo`, `drawing` or `generic`.
- `size`: null, or `{ w, h }` in centimetres from the front. These are estimates.

`confidence` says how much the name gave away:

| Value | Example | Meaning |
| --- | --- | --- |
| `model` | "PS5 Pro" | This device |
| `family` | "PlayStation 5" | One of a few models. `id` is the commonest |
| `brand` | "Xbox" | Something by this maker or in this line |
| `category` | "Soundbar" | Something of this kind |

For all but `model`, show `name` rather than the device's own name. The owner can say which model it is with **Change device or picture**.

## Pictures

A device shows its photo if the package has one, then its drawing, then a generic picture. The photos are not in this repository, because most belong to the makers and have no reuse licence. Don't commit them.

## Changing it

The sources are in `tools/devices/`. After a change, run `node tools/devices/build.mjs` to write `app/devices/data.js`, then `npm test`.

| File | Holds |
| --- | --- |
| `devices.json` | The devices |
| `names.mjs` | What TVs call them |
| `accents.mjs` | Brand colours |
| `logos.json` | Logo paths, made by `import-logos.py` |
| `drawings.json` | Which drawing each device uses and its size, made by `import-drawings.mjs` |

If a device isn't recognised, add the name the TV shows to `names.mjs`. Most names there are assumptions that haven't been checked on a TV yet. Those marked "seen" come from published CEC scans.

Logos come from [theSVG](https://github.com/glincker/thesvg) and [Simple Icons](https://simpleicons.org). The drawings are our own renders, and some show a maker's logo or name. All logos and names remain trademarks of their owners, who have no part in this project.

## Packaging

```
node tools/package.mjs                     # drawings only, safe to share
node tools/package.mjs --photos <folder>   # with photos, for your own TV
```

Only photos with a transparent background are used. The others show as a box on a tile, so those devices keep their drawings; add `--boxed` to use them anyway.

`tools/devices/trim-photos.py` prepares that folder from the collected photos. It cuts off shadows and reflections under a device, so that it stands on the bottom edge of its picture.

This writes a `.zip` to `dist/` for uploading on the Glasshouse dashboard, and leaves the same files unpacked beside it. The one with photos is named `-private`; don't attach it to a release. It needs Node.js 22.2 or later and nothing else.
