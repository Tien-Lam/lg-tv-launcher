# The device library

`app/devices/` sets `window.LauncherDevices`. Every call answers at once.

| Call | Answers |
| --- | --- |
| `match(input)` | `{ id, name, confidence }` for an input as Glasshouse gives it (`{ id, title, port, tuner }`), or `null` |
| `get(id)` | The device, or `null` |
| `categories()` | `[{ id, name }]`, in the picker's order |
| `list(categoryId)` | That category's devices, commonest first |
| `suggest(title)` | Up to six devices for the picker, never empty |
| `search(text)` | Devices whose name fits |
| `generic(input)` | A device with `id: null`, for something unknown |
| `emptyPort()` | A device with `id: null`, for a port with nothing in it |

`confidence` is `model`, `family`, `brand` or `category`. For all but `model`, `id` is only the likeliest device and `name` says what is really known, such as "PlayStation 5".

A device is `{ id, name, brand, category, year, accent, logo, picture, size }`:

- `accent`: the brand's colour, `#rrggbb`.
- `logo`: `{ path, viewBox: [x, y, w, h] }` in one colour, or `null`.
- `picture`: `{ src, w, h, kind }`, never `null`. `kind` is `photo`, `drawing` or `generic`; `w` and `h` are its real pixels.
- `size`: `{ w, h }` in centimetres, or `null`.
