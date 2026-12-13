// His songs: the takes shipped with their notes, one picked at random, and the mouth shapes from the sung syllables
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VISEMES } from '../../shared/protocol.ts';
import { loadSong, SONGS, singEvent, sungShapes } from '../src/sing.ts';

test('each song has its take and its notes; random picks one of them', () => {
  for (const id of SONGS) {
    const s = loadSong(id);
    assert.ok(s, id);
    assert.match(s.file, new RegExp(`assets/voice/songs/${id}\\.flac$`));
    assert.equal(s.song.id, id);
    const last = s.song.notes.at(-1)!;
    assert.ok((s.song.lead + last[0] + last[1]) * 1000 < s.song.len, 'the take holds its last note');
  }
  assert.equal(loadSong('random', () => 0)?.song.id, SONGS[0]);
  assert.equal(loadSong('a song', () => 0.99)?.song.id, SONGS[1]);
});

test('the mouth: the lips shut on m, each vowel held for its note, at rest between phrases', () => {
  const s = loadSong('we-wish-you')!.song;
  const shapes = sungShapes(s);
  assert.deepEqual(shapes[0], [0, 'rest']);
  for (let i = 1; i < shapes.length; i++) {
    assert.ok(shapes[i][0] > shapes[i - 1][0], 'in order');
    assert.notEqual(shapes[i][1], shapes[i - 1][1], 'no repeat');
    assert.ok(VISEMES.includes(shapes[i][1]));
  }
  const at = (ms: number) => shapes.findLast(([t]) => t <= ms)![1];
  const ms = (n: number) => (s.lead + s.notes[n][0]) * 1000;
  // "We wish you a mer-ry Christ-mas": "mer-" opens on m
  const mer = s.notes.findIndex((n) => n[2] === 'Mer-');
  assert.equal(at(ms(mer) + 10), 'closed');
  assert.equal(at(ms(mer) + 120), 'wide');
  // the last long "Year!" holds its vowel to near its end, then rests
  const year = s.notes.findLastIndex((n) => n[2] === 'Year!');
  const end = ms(year) + s.notes[year][1] * 1000;
  assert.equal(at(ms(year) + 300), 'wide');
  assert.equal(at(end + 5), 'rest');
  assert.equal(shapes.at(-1)![1], 'rest');
});

test("the face's act: the notes in ms from the sound's start, the pages", () => {
  const s = loadSong('jingle-bells')!.song;
  const ev = singEvent(s, 1000);
  assert.equal(ev.at, 1000);
  assert.deepEqual(ev.notes[0], [500, Math.round(s.notes[0][1] * 1000)]);
  assert.ok(ev.panels.length >= 1);
});
