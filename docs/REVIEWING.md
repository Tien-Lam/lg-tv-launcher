# Reviewing a pull request

Every pull request gets four reviews before it merges: QA, design, adversarial and code. Each is done by someone, or a fresh Claude session, that didn't write the change. They can run at the same time.

## Setting up

Check out the pull request's branch and merge `main` into it locally, so that you review what will land. Then:

```
npm install --no-save playwright && npx playwright install chromium   # once
npm test
npm start                                                             # http://localhost:8090
```

`?layout=<id>` picks a layout, by its folder's name in `app/layouts/`, and `?tv=<name>` a [stand-in TV](../README.md#try-it-on-a-computer). To compare with `main`, run it beside this one from a `git worktree` with `node dev/server.mjs --port 8091`.

### In Glasshouse's emulator

This runs the packaged launcher on the real Glasshouse server. It needs a copy of [Glasshouse](https://github.com/rorygallagher2024/glasshouse) beside this repository, and Linux or macOS.

```
cd ../glasshouse
# Its stand-in file system puts an uploaded launcher's scripts in the wrong folder. This corrects your copy, once.
perl -pi -e "s/if \(rel.indexOf\('assets'\) !== 0/if (rel.indexOf('home-launcher') === 0 || rel.indexOf('assets') !== 0/" test/mocks/boot-server.js
node scripts/emulate-tv.js --model c2
```

In another terminal, in this repository:

```
node tools/package.mjs
curl --data-binary @dist/lg-input-launcher.zip -H 'Content-Type: application/octet-stream' 'http://localhost:8080/api/home/launcher/upload?name=launcher.zip'
curl -d '{"choose":"own"}' -H 'Content-Type: application/json' http://localhost:8080/api/home/launcher
```

Then open <http://localhost:8080/home/launcher/>. Choose the layout in the launcher's Settings, as Glasshouse drops `?layout=` from the address. Package and upload again after each change. `FakeTV` isn't there, so try covering the launcher in the browser only.

## The four reviews

**QA: does it work?**
- `npm test` passes, and new behaviour has a test that fails without the change.
- Do what the pull request says it does, with the keys alone, in the browser and in the emulator.
- Try what sits next to the change: the other layouts, a reload, Home, Back and covering (`FakeTV.cover(true)`).

**Design: does it look right?**
- Take screenshots at 1920x1080 and 1280x720 and compare them with the chosen design, or with `main` if there is none.
- From the sofa: the focus is obvious, text is readable, nothing is cut off or overlaps.
- Move with the arrows. Focus goes where the eye expects, and everything can be reached.
- Watch things change, not only the screen once it has settled: a flicker doesn't show in a screenshot.
- Try long names, one input and many.

**Adversarial: can it be broken?**
- Odd input: every `?tv=`, empty and very long names, several devices on one port, damaged saved values.
- Failures: `?slow`, `FakeTV.fail('No answer')` for opening things, `FakeTV.stop()` for everything, no room to save, a missing file.
- Timing: hold a key down, press during a change, unplug the input in focus, cover it halfway.

**Code: is it right and simple?**
- Read the whole change and the code around it. Look for wrong results first, then for what could be shorter or already exists in `app/core/`.
- The rules in the [README](../README.md#rules-for-everything-in-app) and [Adding a layout](LAYOUTS.md), and [Glasshouse's rules for launchers](https://github.com/rorygallagher2024/glasshouse/blob/main/docs/development/WRITING-LAUNCHERS.md).
- No tokens, addresses or other private details, in the files or the commits. Every device photo has its owner, licence and source in `credits.txt`.

If a change has nothing for one review to look at, such as design for a change to a guide, that reviewer says so and why.

## Reporting

Each reviewer gives a verdict, **pass** or **fix first**, what they ran, and each problem with the steps to see it. Mark each problem as one of:

- **Must fix**: wrong, broken, unreadable or against the rules. It holds the merge.
- **Could improve**: the author decides, and says why if it is left.

Put a short summary of the four in the pull request's description.

## Merging

1. Fix every must-fix problem. The reviewer who found it checks the fix. If the fix changes more than that, repeat the reviews it affects.
2. Merge `main` in again if it has moved. Repeat a review only if what came in touches the same code.
3. Squash and merge once all four pass and the checks are green on the last commit. No further approval is needed.

Nothing here has to run on a TV. Say in the description whether it did.

## Asking Claude

Paste this into a session with this repository, with the number filled in:

> Review pull request #N by following docs/REVIEWING.md. Use a separate fresh reviewer for each of the four reviews, and give each one the pull request and its section of the guide, not your own opinion. Fix what they find, then merge when all four pass and the checks are green.
