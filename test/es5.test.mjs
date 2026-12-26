// What the launcher ships must run on Chromium 38 (webOS 3 and early 4): ES5, and no newer calls or CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP = join(import.meta.dirname, '..', 'app');
const files = readdirSync(APP, { recursive: true }).map(String);

const JS = [
  [/(?<![.\w$])(?:let|const)\s+[A-Za-z_$[{]/, 'let or const'],
  [/=>/, 'arrow function'],
  [/`/, 'template literal'],
  [/\.\.\./, 'spread'],
  [/(?<![.\w$'"-])class\s+[A-Za-z_$]/, 'class'],
  [/(?<![.\w$])(?:async|await)\s/, 'async'],
  [/(?<![.\w$])fetch\s*\(/, 'fetch'],
  [/Object\.(?:assign|values|entries)\b|Array\.from\b/, 'ES6 built-in'],
  [/(?<!classList)\.(?:includes|startsWith|endsWith|padStart|padEnd|repeat|find|findIndex|closest|append|prepend|remove|replaceChildren|flat|flatMap)\s*\(/, 'newer method'],
  [/new\s+(?:Map|Set|WeakMap|Proxy|Promise|ResizeObserver|IntersectionObserver)\b/, 'newer object'],
  [/classList\.toggle\([^)]*,/, 'classList.toggle with two arguments'],
];
const CSS = [
  [/var\(--/, 'custom property'], [/display\s*:\s*(?:inline-)?grid/, 'grid'], [/(?<![-\w])(?:row-|column-)?gap\s*:/, 'gap'],
  [/position\s*:\s*sticky/, 'sticky'], [/(?<![-\w])(?:aspect-ratio|inset)\s*:/, 'aspect-ratio or inset'],
  [/(?<![-\w.])(?:min|max|clamp)\(/, 'min(), max() or clamp()'], [/:(?:is|where|has|focus-visible)\b/, 'newer selector'], [/backdrop-filter/, 'backdrop-filter'],
];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[\s;{}(,])\/\/.*$/gm, '$1')
  .replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/"(?:[^"\\\n]|\\.)*"/g, '""');

for (const [ext, rules] of [['.js', JS], ['.css', CSS]]) {
  test(`app ${ext} files suit the oldest TV browser`, () => {
    const hits = [];
    for (const f of files.filter((f) => f.endsWith(ext))) {
      strip(readFileSync(join(APP, f), 'utf8')).split('\n').forEach((line, i) => {
        for (const [re, why] of rules) if (re.test(line)) hits.push(`app/${f}:${i + 1} ${why}`);
      });
    }
    assert.deepEqual(hits, []);
  });
}

test('nothing loads from the internet', () => {
  const hits = files.filter((f) => /\.(js|css|html)$/.test(f) && /(?:src|href|url\()\s*=?\s*['"]?https?:/.test(readFileSync(join(APP, f), 'utf8')));
  assert.deepEqual(hits, []);
});
