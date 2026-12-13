// Settings › General › Shortcuts: the key pressed, as niri writes it (qml/settings/combo.mjs)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capsOf, comboOf } from '../../qml/settings/combo.mjs';

const SHIFT = 0x02000000;
const CTRL = 0x04000000;
const ALT = 0x08000000;
const META = 0x10000000;

test("Qt's key and modifiers as niri names them, in niri's order", () => {
  assert.equal(comboOf(0x42, CTRL | SHIFT), 'Ctrl+Shift+B');
  assert.equal(comboOf(0x42, SHIFT | META), 'Super+Shift+B');
  assert.equal(comboOf(0x20, ALT | CTRL), 'Ctrl+Alt+Space');
  assert.equal(comboOf(0x01000031, META), 'Super+F2');
  assert.equal(comboOf(0x01000016, CTRL), 'Ctrl+Page_Up');
  assert.equal(comboOf(0x2f, META), 'Super+Slash');
  // Shift's signs are the keys under them
  assert.equal(comboOf(0x21, CTRL | SHIFT), 'Ctrl+Shift+1');
  assert.equal(comboOf(0x3f, CTRL | SHIFT), 'Ctrl+Shift+Slash');
  assert.equal(comboOf(0x01000002, CTRL | SHIFT), 'Ctrl+Shift+Tab');
});

test('a modifier alone, or a key niri does not bind, waits for the next key', () => {
  for (const k of [0x01000020, 0x01000021, 0x01000023, 0x01000053, 0x01001103]) assert.equal(comboOf(k, CTRL), null);
  assert.equal(comboOf(0xe9, CTRL), null);
});

test('the caps drawn for a combo', () => {
  assert.deepEqual(capsOf('Mod+Shift+B'), ['Super', 'Shift', 'B']);
  assert.deepEqual(capsOf('Ctrl+Page_Up'), ['Ctrl', 'Page Up']);
  assert.deepEqual(capsOf(''), []);
});
