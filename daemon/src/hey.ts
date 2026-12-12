// The hey gag: in the Spider-Verse look, a greeting now and then gets BMO's hey face instead of words.

// salut, hey, bonjour, hello, coucou, yo or hi, maybe then bmo, with any punctuation around
const GREET =
  /^(?:salut|hey|bonjour|hello|coucou|yo|hi)(?![\p{L}\p{N}])[\s\p{P}\p{S}]*(?:bmo(?![\p{L}\p{N}])[\s\p{P}\p{S}]*)?/iu;

// One time in five, never twice in a row (last: the previous greeting got it). null: not a greeting (or not that
// look); face: play it; only: the message is nothing but the greeting, so the daemon answers 'hey' itself
export function heyFace(text: string, look: unknown, last: boolean, rand = Math.random) {
  const m = look === 'spiderverse' ? text.trim().match(GREET) : null;
  if (!m) return null;
  const face = !last && rand() < 0.2;
  return { face, only: face && m[0].length === text.trim().length };
}
