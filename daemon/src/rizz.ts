// The rizz gag: asked for the system's updates, complimented, flirted with or told "rizz", BMO now and then (one
// time in five) raises a brow, puts on his rizz face and teases: "T'es en manque hein !". For a compliment, a
// flirt or "rizz", half the time the model writes a cheeky line of its own instead. The dice are rolled here,
// never by the model.
import type { Lang } from '../../shared/protocol.ts';
import { looksEnglish, Sentences } from './say-block.ts';

// the line at the start of his reply and in his bubble, in the reply's language, and what he says aloud
export const RIZZ_LINES = { fr: "T'es en manque hein !", en: 'Feeling needy, huh?' };
export const RIZZ_SAID = 'Feeling needy, huh?';

// what the model is told, ahead of the message, when the line is its own
export const RIZZ_NOTE =
  '[BMO\'s rizz: start the text on your screen with one short cheeky line of your own, alone on its first line, in the language of your reply (at most eight words), teasing the user the way "T\'es en manque hein !" ("Feeling needy, huh?") does; then answer as usual. Your <say> block starts with that line in English.]';

// a word or words on their own: no letter, digit or hyphen right before or after (\b knows no accents)
const word = (src: string) => new RegExp(`(?<![\\p{L}\\p{N}-])(?:${src})(?![\\p{L}\\p{N}-])`, 'iu');
// the whole message is this, give or take please and punctuation
const only = (src: string) =>
  new RegExp(`^(?:please\\s+)?(?:${src})(?:\\s+(?:please|pls|now|stp|svp))?[\\s\\p{P}\\p{S}]*$`, 'iu');

// mises à jour, màj (accents often left out)
const MAJ = 'mises?\\s+[àa]\\s+jour|m[àa]j';
// up to three words in between
const GAP = "(?:[\\p{L}'-]+\\s+){0,3}?";

const UPDATE_FR = [
  // mets à jour, mets le système à jour, mettre tout ça à jour
  word(`(?:re)?(?:mets|mettre|mettez)(?:[\\s-]+moi)?\\s+${GAP}[àa]\\s+jour`),
  // fais, lance, installe, vérifie, cherche les mises à jour
  word(
    `(?:fais|faire|lance[rz]?|installe[rz]?|v[ée]rifie[rz]?|cherche[rz]?|regarde[rz]?|check(?:e|er)?)\\s+${GAP}(?:${MAJ}|updates?|upgrades?)`,
  ),
  // y a des mises à jour ? des màj dispo ?
  word(`(?:y\\s*a|y'a|il\\s+y\\s+a)\\s+(?:des|une|de|d')\\s*(?:nouvelles\\s+)?(?:${MAJ})`),
  word(`(?:${MAJ})\\s+(?:dispo|disponibles?)`),
  only(`(?:la\\s+|les\\s+)?(?:${MAJ})`),
];
const UPDATE_EN = [
  // check for updates, look for new updates
  word('(?:check|look|search)(?:ing)?\\s+(?:for\\s+)?(?:(?:new|system|the|any|my)\\s+)*updates?'),
  // any updates? are there updates
  word('(?:any|are\\s+there(?:\\s+any)?|got\\s+any)\\s+(?:new\\s+|system\\s+|pending\\s+)?updates?'),
  // update my system, upgrade the pc, update everything
  word(
    '(?:update|upgrade)\\s+(?:my\\s+|the\\s+|this\\s+|your\\s+)?(?:system|pc|computer|machine|laptop|fedora|packages?|everything|apps|software|os|flatpaks?)',
  ),
  // run, install, do the updates
  word('(?:run|install|do|apply|start)\\s+(?:(?:the|all|my|system|pending)\\s+)*(?:updates?|upgrades?)'),
  word('(?:dnf|flatpak)\\s+(?:-\\S+\\s+)*(?:update|upgrade)'),
  word('system\\s+(?:update|upgrade)s?'),
  only('updates?|upgrades?'),
];

// t'es, tu es, t es (and tes, typed fast), then words that only make it stronger
const YOU_FR = "(?:t'?\\s?es|tu\\s+es|vous\\s+[êe]tes|t'?\\s?[ée]tais|tu\\s+[ée]tais)\\s+";
const MORE_FR =
  '(?:(?:trop|si|tellement|vraiment|super|hyper|grave|vachement|carr[ée]ment|juste|franchement|quand\\s+m[êe]me|beaucoup|bien|le\\s+plus|la\\s+plus)\\s+)*';
const NICE_FR =
  'beau|belle|bo|beau\\s+gosse|mignon(?:ne)?|chou|choupi(?:nou)?|sexy|canon|bg|magnifique|parfait|g[ée]nial|adorable|craquant|charmant|styl[ée]|incroyable|fort|dou[ée]|dr[ôo]le|meilleure?|(?:un|une|mon|ma)\\s+(?:amour|ange|g[ée]nie|bg|star|crush|pr[ée]f[ée]r[ée]e?)|mon\\s+(?:type|genre)|[àa]\\s+croquer';
const FLIRT_FR = [
  word(`${YOU_FR}${MORE_FR}(?:le\\s+|la\\s+)?(?:${NICE_FR})`),
  // je t'aime, je t'adore, jtm, j'te kiffe; not "je t'aime pas"
  word("(?:je\\s+|j'|j)(?:t'?\\s?|te\\s+)(?:aime|adore|kiffe)(?!\\s+(?:pas|plus|point)(?![\\p{L}]))|jtm"),
  word(
    "(?:on\\s+se\\s+marie|[ée]pouse[\\s-]moi|m'[ée]pouser|sors\\s+avec\\s+moi|sortir\\s+avec\\s+moi|bisous?|beau\\s+gosse)",
  ),
  word('mon\\s+(?:c(?:œ|oe)ur|ch[ée]ri|amour|b[ée]b[ée]|beau|loulou)'),
  word(
    "tu\\s+me\\s+(?:plais|fais\\s+craquer)|je\\s+craque\\s+pour\\s+toi|(?:amoureux|amoureuse|fou|folle|dingue)\\s+de\\s+toi|(?:t'as|tu\\s+as)\\s+(?:de|d')\\s*(?:beaux|jolis)\\s+yeux",
  ),
];
const YOU_EN = "(?:you(?:'re|\\s+are|re)|u\\s+r|ur|you\\s+look)\\s+";
const MORE_EN =
  '(?:(?:so+|really|very|such|totally|super|pretty|kinda|truly|honestly|literally|absolutely|too|the\\s+most|a)\\s+)*';
const NICE_EN =
  'cute|cutie|adorable|handsome|beautiful|pretty|gorgeous|sexy|hot|charming|amazing|awesome|perfect|the\\s+best|my\\s+favou?rite|genius|legend|cool|lovely|sweet|stunning|smart|brilliant|wonderful|great|good[\\s-]looking';
const FLIRT_EN = [
  word(`${YOU_EN}${MORE_EN}(?:${NICE_EN})`),
  // i love you, love u; not "don't love you"
  word("(?<!(?:not|n't|never)\\s+)(?:i\\s+)?(?:love|adore|luv)\\s+(?:you|u|ya)|ily|i\\s+like\\s+you"),
  word(
    '(?:will\\s+you\\s+)?marry\\s+me|be\\s+my\\s+(?:valentine|boyfriend|girlfriend|bf|gf|bae)|date\\s+me|go\\s+out\\s+with\\s+me|kiss\\s+me|(?:have|got)\\s+a\\s+crush\\s+on\\s+you',
  ),
  word('(?:hey|hi|hello)\\s+(?:cutie|handsome|gorgeous|sexy|babe|sweetie|sweetheart)'),
];
const RIZZ = word('rizz(?:ler|lers|ed|ing|y|z+)?');

export type RizzTrigger = { kind: 'update' | 'flirt'; lang: 'fr' | 'en' | null };

// What in a message can bring the gag on, and the language its words say; null: nothing
export function rizzTrigger(text: string): RizzTrigger | null {
  const t = text.replace(/[’ʼ]/g, "'").normalize('NFC');
  if (RIZZ.test(t)) return { kind: 'flirt', lang: null };
  // English first: "check for updates" is English, "check les mises à jour" French
  if (UPDATE_EN.some((r) => r.test(t))) return { kind: 'update', lang: 'en' };
  if (UPDATE_FR.some((r) => r.test(t))) return { kind: 'update', lang: 'fr' };
  if (FLIRT_FR.some((r) => r.test(t))) return { kind: 'flirt', lang: 'fr' };
  if (FLIRT_EN.some((r) => r.test(t))) return { kind: 'flirt', lang: 'en' };
  return null;
}

// One time in five. line: his line, or null when the model writes its own (a compliment, a flirt or "rizz",
// half the time); lang: the reply's (the message's words, else the reply language setting)
export function rizzGag(text: string, chatLang: Lang, rand = Math.random) {
  const t = rizzTrigger(text);
  if (!t || rand() >= 0.2) return null;
  const lang = t.lang ?? (chatLang === 'en' || looksEnglish(text) ? 'en' : 'fr');
  return { line: t.kind === 'flirt' && rand() < 0.5 ? null : RIZZ_LINES[lang], lang };
}

// The model's own line once it is whole: the first line of its text, or at the reply's end its first sentence;
// '' when it is too long for a bubble; null: not whole yet
export function ownLine(shown: string, end: boolean): string | null {
  const s = shown.trimStart();
  const nl = s.indexOf('\n');
  const line = nl >= 0 ? s.slice(0, nl) : end ? (new Sentences().push(`${s} `)[0] ?? '') : null;
  if (line === null) return null;
  const l = line.replace(/[*_`#>]/g, '').trim();
  return l.length <= 60 ? l : '';
}

// The first sentence of what he says aloud
export function firstSaid(said: string): string {
  return new Sentences().push(`${said} `)[0] ?? '';
}
