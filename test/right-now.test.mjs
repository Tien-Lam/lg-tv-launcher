// What the Right now layout suggests, for made-up histories.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const window = { Launcher: { addLayout() {}, ui: {} } };
vm.runInNewContext(readFileSync(join(import.meta.dirname, '..', 'app/layouts/right-now/layout.js'), 'utf8'), { window });
const { suggest } = window.Launcher.rightNow;

const NOW = new Date(2026, 11, 18, 20, 40); // A Friday
const input = (key, more) => ({ key, empty: false, ...more });
const all = [input('ps5'), input('switch'), input('atv')];
const ago = (days, h, m = 0, from = NOW) => new Date(from.getFullYear(), from.getMonth(), from.getDate() - days, h, m).getTime();
const open = (key, days, h, m, from) => ({ kind: 'input', key, at: ago(days, h, m, from) });
const ask = (history, { now = NOW, inputs = all, last = 'atv' } = {}) => {
  const s = suggest({ inputs, last, history: [...history].sort((a, b) => a.at - b.at) }, now);
  return s && { ...s };
};
const LAST = 'Pick up where you left off:';

test('a habit of this weekday', () => {
  const h = [35, 28, 21, 7].map((d) => open('ps5', d, 20, 10)).concat(open('atv', 14, 20), open('atv', 1, 20));
  assert.deepEqual(ask(h), { key: 'ps5', line: 'Friday nights are for', why: 'You opened it on four of the last five Fridays.' });
});

test('counts only the weeks since the first use, and each day once', () => {
  const h = [open('ps5', 14, 20), open('ps5', 14, 21), open('ps5', 7, 20)];
  assert.equal(ask(h).why, 'You opened it on each of the last two Fridays.');
});

test('another time of day is not this habit', () => {
  assert.equal(ask([28, 21, 14, 7].map((d) => open('ps5', d, 9))).line, LAST);
});

test('after midnight is still last night', () => {
  const now = new Date(2026, 11, 19, 0, 30);
  const h = [21, 14, 7].map((d) => open('ps5', d, 23, 30, NOW));
  assert.deepEqual([ask(h, { now }).key, ask(h, { now }).line], ['ps5', 'Friday nights are for']);
});

test('weekdays and weekends without a habit of the day', () => {
  const h = [1, 2, 3].map((d) => open('switch', d, 20));
  assert.deepEqual(ask(h), { key: 'switch', line: 'Weekday nights are for', why: 'You opened it around this time on each of the last three weekdays.' });
  assert.equal(ask(h.slice(1)).line, LAST);
  const saturday = new Date(2026, 11, 19, 9, 15);
  assert.equal(ask([open('switch', 6, 9, 0, saturday), open('switch', 7, 9, 0, saturday)], { now: saturday }).line, 'Weekend mornings are for');
});

test('no suggestion when nothing is usual', () => {
  const h = [open('ps5', 28, 20), open('switch', 21, 20), open('atv', 14, 20), open('atv', 14, 20), open('switch', 7, 20), open('ps5', 4, 8)];
  assert.equal(ask([...h, open('ps5', 35, 20), open('atv', 7, 21), open('x', 1, 20)]).line, LAST);
});

test('the first days show the last input, then say so differently', () => {
  assert.deepEqual(ask([open('atv', 1, 9)]), { key: 'atv', line: LAST, why: 'Suggestions start after a few days of use.' });
  assert.equal(ask([open('atv', 20, 9)]).why, 'It’s the last one you opened.');
  assert.deepEqual(ask([], { last: null }), { key: 'ps5', line: 'Start with', why: 'Suggestions start after a few days of use.' });
});

test('never suggests what is gone, empty, or from the future', () => {
  const h = [21, 14, 7].map((d) => open('ps5', d, 20));
  assert.equal(ask(h, { inputs: [input('ps5', { empty: true }), input('atv')] }).key, 'atv');
  assert.equal(ask(h, { inputs: [input('switch')] }).key, 'switch');
  assert.equal(ask(h, { now: new Date(2020, 0, 3, 20, 40) }).line, LAST);
  assert.equal(ask([], { inputs: [input('hdmi1', { empty: true })], last: null }).key, 'hdmi1');
  assert.equal(ask([], { inputs: [] }), null);
});
