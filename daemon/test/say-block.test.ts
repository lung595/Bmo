// The <say> block taken out of a streamed reply, the spoken sentences, and what Piper reads.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fallbackLine, looksEnglish, SayFilter, Sentences, speakable, splitSay } from '../src/say-block.ts';

const REPLY = '<say>Hi! BMO is here. The Wi-Fi is on.</say>\n\nSalut ! Le Wi-Fi est activé, `nmcli` le dit.';

// every way to cut the reply in two or three chunks gives the same screen text and spoken text
test('a block cut anywhere, even inside a tag, comes out whole', () => {
  for (let i = 0; i <= REPLY.length; i++)
    for (const j of [i, Math.min(REPLY.length, i + 3), Math.min(REPLY.length, i + 7)]) {
      const f = new SayFilter();
      let shown = '',
        said = '';
      for (const c of [REPLY.slice(0, i), REPLY.slice(i, j), REPLY.slice(j)]) {
        const p = f.push(c);
        shown += p.shown;
        said += p.said;
      }
      const e = f.end();
      shown += e.shown;
      said += e.said;
      assert.equal(shown, 'Salut ! Le Wi-Fi est activé, `nmcli` le dit.', `cut at ${i},${j}`);
      assert.equal(said, 'Hi! BMO is here. The Wi-Fi is on.');
      assert.equal(f.found, true);
    }
});

test('the screen never sees a tag, not even half of one, while it streams', () => {
  const f = new SayFilter();
  const seen = ['<', 's', 'a', 'y', '>', 'Hi', '!', '<', '/', 'SAY', '>', 'Coucou'].map((c) => f.push(c).shown);
  assert.deepEqual(seen.join('|'), '|||||||||||Coucou');
  // a lone "<" in the text is let go once it cannot be a tag
  const g = new SayFilter();
  assert.equal(g.push('a <').shown, 'a ');
  assert.equal(g.push(' b').shown, '< b');
});

test('no block, a block after some text, a block left open', () => {
  assert.deepEqual(splitSay('Just text.'), { shown: 'Just text.', said: '' });
  assert.deepEqual(splitSay('Let me look. <say>Found it!</say> Voilà.'), {
    shown: 'Let me look. Voilà.',
    said: 'Found it!',
  });
  assert.deepEqual(splitSay('<say>Oops, BMO never closed it'), { shown: '', said: 'Oops, BMO never closed it' });
});

test('sentences: whole once their end mark is followed by a space, the rest on flush', () => {
  const s = new Sentences();
  assert.deepEqual(s.push('Hi! BMO is he'), ['Hi!']);
  assert.deepEqual(s.push('re. Wi-Fi is 3.5 GHz'), ['BMO is here.']);
  assert.deepEqual(s.push(' now… Ok'), ['Wi-Fi is 3.5 GHz now…']);
  assert.deepEqual(s.flush(), ['Ok']);
  assert.deepEqual(s.flush(), []);
});

test('what Piper reads: his name, no markdown, no emoji, no links', () => {
  assert.equal(speakable('Hey BMO! **B.M.O** is `here` 🎮 https://x.io/a'), 'Hey Beemo! Beemo is here the link');
  assert.equal(speakable('heyBMO rocks'), 'hey Beemo rocks');
});

test('the fallback: a short first English sentence, else nothing', () => {
  assert.equal(looksEnglish('Your Wi-Fi is on and the screen is bright.'), true);
  assert.equal(looksEnglish('Ton Wi-Fi est activé et la luminosité est à fond.'), false);
  assert.equal(looksEnglish('Salut ! Le son est à 30 %.'), false);
  assert.equal(fallbackLine('Your Wi-Fi is on. Run `nmcli` to see it.'), 'Your Wi-Fi is on.');
  assert.equal(fallbackLine('Le Wi-Fi est activé. Tu veux autre chose ?'), '');
  assert.equal(fallbackLine(`The ${'very '.repeat(40)}long sentence is here.`), '');
});
