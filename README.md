# lg-tv-launcher

A home screen for LG TVs that puts what is plugged in first: each input with its device's picture, logo and name. Apps are there too, one step away.

It runs through [Glasshouse](https://github.com/rorygallagher2024/glasshouse), which puts it in place of LG's Home on a rooted TV. It has not been tried on a TV yet.

## Try it on a computer

With Node 22.2 or newer:

```
npm start
```

Open <http://localhost:8090>. A stand-in plays the TV. The arrow keys are the remote's, Enter is OK (hold it for options) and Escape is Back.

- `?tv=simple` picks another stand-in TV: `mixed`, `simple`, `unknown`, `many`, `one`, `empty` or `none`.
- `?layout=side-menu` shows one layout, even one that is not ready yet.
- `?slow` starts as a TV that is still booting.
- `FakeTV` in the browser's console plugs things in, covers the launcher and more: see [dev/glasshouse.js](dev/glasshouse.js).

## Your own pictures

On a phone or computer, open the launcher's address with `#pictures` at the end: `http://<TV's address>:<port>/home/launcher/#pictures`. Each picture is made small, and there is room for about eight. On the TV, hold OK on the input, then choose **Change device or picture**, **My own picture** and **Show the picture I picked**.

If the Glasshouse dashboard asks for a token, that page answers only on the TV itself.

## Where things are

| Folder | What it holds |
| --- | --- |
| `app/` | The launcher, exactly as it is packaged |
| `app/core/` | What every layout shares: reading the TV, the remote, saved choices, the shared screens |
| `app/layouts/` | One folder for each layout |
| `app/devices/` | The device library: names, logos, pictures and name matching |
| `dev/` | The stand-in for Glasshouse, and a small server |
| `test/` | `npm test`. The browser tests need Playwright and are skipped without it |

- [Adding a layout](docs/LAYOUTS.md)
- [The device library's calls](docs/DEVICES.md)
- [Reviewing a pull request](docs/REVIEWING.md)

## Rules for everything in `app/`

- **ES5 and old CSS.** The oldest TVs Glasshouse supports run Chromium 38. `npm test` checks.
- **Credit every photo.** Most device photos belong to their makers. [Device library](docs/DEVICES.md#pictures) says how to add one or take one out.
- **Nothing from the internet.** Fonts and pictures are bundled.

## Credits

The fonts are [Onest](https://github.com/simpals/onest) and [Instrument Sans](https://github.com/Instrument/instrument-sans), under the SIL Open Font License; each folder of fonts has its licence. Brand names and logos belong to their owners. So do the device photos, which no licence of this project covers: [credits.txt](app/devices/photos/credits.txt) names the owner and source of each.
