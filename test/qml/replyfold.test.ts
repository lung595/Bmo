// A card with many rows: the reply first, the auto rows folded under one line (qml/chat/exchanges.mjs rowsOf), then
// the real screen with Qt's qmltestrunner (tst_replyfold.qml, skipped without it), its pictures in test/qml/out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowsOf } from '../../qml/chat/exchanges.mjs';
import { RUNNER, runQmlTest } from './qmltest.ts';

const row = (id: string, o: object = {}) => ({ id, command: id, state: 'done', code: 0, ...o });

test('five rows or more, the turn over: the reply first, the auto rows folded; a card or a real failure in sight', () => {
  const cmds = [
    row('fixed', { auto: true, failed: 'Target not found', fixed: true }),
    row('card'),
    row('red', { auto: true, failed: 'No timer' }),
    row('auto1', { auto: true }),
    row('auto2', { auto: true }),
  ];
  const ids = (v: any) => v.rows.map((c: any) => c.id);
  const folded = rowsOf(cmds, false, false);
  assert.equal(folded.first, true);
  assert.equal(folded.folded, 3);
  assert.deepEqual(ids(folded), ['card', 'red']);
  // unfolded: every row, in its order
  assert.deepEqual(
    ids(rowsOf(cmds, false, true)),
    cmds.map((c) => c.id),
  );
  // four rows, or the turn still running: as before, every row above the reply
  assert.deepEqual(rowsOf(cmds.slice(1), false, false), { first: false, rows: cmds.slice(1), folded: 0 });
  assert.deepEqual(rowsOf(cmds, true, false), { first: false, rows: cmds, folded: 0 });
  // all asked on a card: the reply first, nothing to fold
  const cards = [1, 2, 3, 4, 5].map((n) => row(String(n)));
  assert.deepEqual(rowsOf(cards, false, false), { first: true, rows: cards, folded: 0 });
});

test('the real screen: the reply, the line, the cards; a click unfolds', { skip: !RUNNER }, () => {
  runQmlTest('tst_replyfold.qml');
});
