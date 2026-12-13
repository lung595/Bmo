// Quick commands: a plain order ("coupe le bluetooth", "mets le son à 30", "set the volume to 30") is done
// without a model, through the same bmo-pc tools a model would call, so the same gate, cards and categories hold
// (Settings › Approvals). Only fixed phrasings in French or English, with every value read and checked; anything
// else, or a value that cannot be found (no app by that name, two headsets), goes to the model. When something is
// missing (which network, a gateway for a fixed address), BMO asks one short question and the model takes the
// answer. On the brain bench such an order took 2.4 s and ~33k tokens through a model; here ~0.1 s and none.
import type { Lang, Move, Widget } from '../../shared/protocol.ts';

export type QuickLang = 'fr' | 'en';
// a tool's answer: ok false when it failed or was refused
export type Call = (tool: string, args: Record<string, unknown>) => Promise<{ ok: boolean; text: string }>;
// screen: what the chat shows (the reply language); say: his English line for the voice
export type Outcome = { screen: string; say: string };
export type Quick = { lang: QuickLang; run: (call: Call) => Promise<Outcome | null> };
// what a matched order does, in the language the reply is written in
type Act = (lang: QuickLang, call: Call) => Promise<Said | null>;

// a line, or a few to pick from at random so the same order does not always get the same words
type Line = string | string[];
type Texts = [fr: Line, en: Line, say: Line];
// an outcome before its lines are picked
type Said = { screen: Line; say: Line };
const pick = (lang: QuickLang, t: Texts): Said => ({ screen: lang === 'fr' ? t[0] : t[1], say: t[2] });
// rand() is in [0, 1]: 1 (a test's, or BMO_RIZZ=off) is the first line
const choose = (l: Line, rand: () => number) =>
  typeof l === 'string' ? l : l[Math.floor(rand() * l.length) % l.length];

// Numbers said aloud in words, as his voice rules want ("thirty percent")
const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function words(n: number): string {
  if (n >= 100) return 'one hundred';
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10) - 2] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

// The tool's own answer when it did not do it: refused on the card, the user kept their value, or an error
function failed(lang: QuickLang, text: string): Said {
  if (/^Denied by the user/.test(text))
    return pick(lang, [
      ["D'accord, je n'y touche pas.", 'Pas de souci, je laisse comme ça.'],
      ['Okay, I left it alone.', 'No problem, I left it as it is.'],
      ['Okay, BMO left it alone.', 'No problem, BMO will not touch it.'],
    ]);
  const kept = text.match(/kept it at (\S+?):/);
  if (kept)
    return pick(lang, [
      `Tu as gardé ta valeur (${kept[1]}), je n'y touche plus.`,
      `You kept your value (${kept[1]}): I will not touch it again.`,
      'You kept your value, so BMO left it.',
    ]);
  const line = text.split('\n')[0].slice(0, 200);
  return pick(lang, [
    `Je n'ai pas pu : ${line}`,
    `I could not do it: ${line}`,
    'Oh no, BMO could not do it. It is on my screen.',
  ]);
}

// One tool call, and the words for its success
const one =
  (tool: string, args: Record<string, unknown>, ok: Texts): Act =>
  async (lang, call) => {
    const r = await call(tool, args);
    // the user kept their own value: the tool did nothing, though it did not fail
    return r.ok && !/kept it at \S+?:/.test(r.text) ? pick(lang, ok) : failed(lang, r.text);
  };

// ── What each order does ──

const pct = (s: string) => Math.min(100, Number(s));
const radio = (what: string, on: boolean): Act => {
  const tool = /blue/i.test(what) ? 'bluetooth' : 'wifi';
  const name = tool === 'bluetooth' ? 'Bluetooth' : 'Wi-Fi';
  return one(
    tool,
    { action: on ? 'on' : 'off' },
    on
      ? [
          [`${name} allumé.`, `${name} allumé, prêt à causer !`, `Et hop, ${name} allumé !`],
          [`${name} on.`, `${name} is on, ready to chat!`, `Boop, ${name} on!`],
          [`${name} is on!`, `BMO woke up the ${name}!`, `Boop! ${name} is on.`],
        ]
      : [
          [`${name} coupé.`, `${name} coupé, il fait dodo.`, `Et hop, plus de ${name} !`],
          [`${name} off.`, `${name} is off, napping now.`, `Boop, no more ${name}!`],
          [`${name} is off!`, `BMO put the ${name} to sleep.`, `Boop! No more ${name}.`],
        ],
  );
};
const volume = (v: number): Act =>
  one('volume', { action: 'set', value: v }, [
    [`Son à ${v} %.`, `Volume à ${v} %, pile poil.`, `Hop, le son est à ${v} % !`],
    [`Volume at ${v}%.`, `Volume at ${v}%, just right.`, `There, sound at ${v}%!`],
    [`Volume at ${words(v)} percent!`, `BMO set the sound to ${words(v)} percent.`, `There, ${words(v)} percent!`],
  ]);
const louder = (up: boolean): Act =>
  one(
    'volume',
    { action: up ? 'up' : 'down' },
    up
      ? [
          ['Son monté.', 'Un peu plus fort !', 'Et hop, ça monte !'],
          ['Volume up.', 'A bit louder!', 'Turning it up!'],
          ['A bit louder!', 'Louder, louder!', 'BMO turned it up!'],
        ]
      : [
          ['Son baissé.', 'Un peu moins fort.', 'Chut, ça baisse.'],
          ['Volume down.', 'A bit quieter.', 'Shh, turning it down.'],
          ['A bit quieter.', 'Shh, BMO turned it down.', 'Nice and soft now.'],
        ],
  );
const pause = (stop: boolean): Act =>
  one(
    'media_control',
    { action: stop ? 'pause' : 'play' },
    stop
      ? [
          ['Pause.', 'Musique en pause.', 'Pause ! BMO attend.'],
          ['Paused.', 'Music paused.', 'Paused! BMO is waiting.'],
          ['Paused!', 'Music on hold!', 'BMO pressed pause.'],
        ]
      : [
          ['Lecture.', 'La musique repart !', 'Et ça repart !'],
          ['Playing.', 'Music back on!', 'And we are back!'],
          ['Music on!', 'Here comes the music!', 'BMO pressed play!'],
        ],
  );
const skip = (next: boolean): Act =>
  one(
    'media_control',
    { action: next ? 'next' : 'previous' },
    next
      ? [
          ['Morceau suivant.', 'Au suivant !', 'Hop, la suivante !'],
          ['Next track.', 'Next one!', 'Skipping ahead!'],
          ['Next song!', 'Next one, please!', 'Skip!'],
        ]
      : [
          ['Morceau précédent.', 'On revient en arrière !', 'Hop, la précédente !'],
          ['Previous track.', 'Going back one!', 'Rewind one song!'],
          ['Back one song!', 'Going back!', 'Rewind!'],
        ],
  );
const brightness = (v: number): Act =>
  one('screen', { action: 'brightness', value: v }, [
    [`Luminosité à ${v} %.`, `Écran à ${v} % de lumière.`, `Hop, luminosité à ${v} % !`],
    [`Brightness at ${v}%.`, `Screen light at ${v}%.`, `There, brightness at ${v}%!`],
    [
      `Brightness at ${words(v)} percent!`,
      `BMO set the light to ${words(v)} percent.`,
      `There, ${words(v)} percent bright!`,
    ],
  ]);
const night = (on: boolean): Act =>
  one(
    'screen',
    { action: on ? 'night_on' : 'night_off' },
    on
      ? [
          ['Mode nuit activé.', 'Mode nuit activé, tout doux pour les yeux.', 'Lumière chaude, mode nuit !'],
          ['Night mode on.', 'Night mode on, easy on the eyes.', 'Warm light, night mode!'],
          ['Night mode on, cozy!', 'Cozy night light!', 'BMO made the screen warm and sleepy.'],
        ]
      : [
          ['Mode nuit désactivé.', 'Mode nuit coupé, retour aux vraies couleurs.', 'Fini le mode nuit !'],
          ['Night mode off.', 'Night mode off, real colours back.', 'No more night mode!'],
          ['Night mode off!', 'Bright colours are back!', 'Good morning, colours!'],
        ],
  );
const POWER: Record<string, Texts> = {
  'power-saver': [
    ["Mode économie d'énergie.", "Économie d'énergie : BMO fait attention !"],
    ['power-saver profile.', 'Power saver: BMO is saving energy!'],
    ['Power saver mode!', 'BMO is saving energy!'],
  ],
  performance: [
    ['Mode performance.', 'Mode performance, à fond !'],
    ['performance profile.', 'Performance mode, full speed!'],
    ['Performance mode!', 'Full speed ahead!'],
  ],
  balanced: [
    ['Mode équilibré.', 'Mode équilibré, ni trop ni trop peu.'],
    ['balanced profile.', 'Balanced mode, not too much, not too little.'],
    ['Balanced mode!', 'Nice and balanced!'],
  ],
};
const power = (p: string): Act => one('power_profile', { action: 'set', profile: p }, POWER[p]);
const dnd = (on: boolean): Act =>
  one(
    'notifications',
    { action: 'dnd', on },
    on
      ? [
          ['Ne pas déranger activé.', 'Chut ! Plus de notifications.', 'Ne pas déranger : BMO garde la porte.'],
          ['Do not disturb on.', 'Shh! No more notifications.', 'Do not disturb: BMO guards the door.'],
          ['Shh, do not disturb is on.', 'BMO is guarding the door!', 'Shh! Quiet time.'],
        ]
      : [
          ['Ne pas déranger désactivé.', 'Les notifications reviennent !', 'Ne pas déranger coupé.'],
          ['Do not disturb off.', 'Notifications are back!', 'Do not disturb is off.'],
          ['Do not disturb is off.', 'Notifications are back!', 'The door is open again!'],
        ],
  );
const widget = (name: Widget): Act =>
  one('show_widget', { name }, [
    ['Voilà.', 'Tiens, regarde !', 'Et voilà !'],
    ['Here it is.', 'Take a look!', 'There you go!'],
    ['Here you go!', 'Look at this!', 'Ta-da!'],
  ]);
const act = (move: Move, times: number): Act =>
  one('bmo_act', times > 1 ? { move, times: Math.min(times, 5) } : { move }, [
    ['Et voilà !', 'Ta-da !', 'Tu as vu ça ?'],
    ['Ta-da!', 'There you go!', 'Did you see that?'],
    ['Ta-da!', 'Did you see that?', 'BMO is the best!'],
  ]);
// niri's workspaces and DMS's theme: a fixed command, the gate decides as for any command
const workspace = (n: number): Act =>
  one('run_shell', { command: `niri msg action focus-workspace ${n}`, why: `Switch to workspace ${n}.` }, [
    [`Bureau ${n}.`, `Direction bureau ${n} !`, `Hop, bureau ${n} !`],
    [`Workspace ${n}.`, `Off to workspace ${n}!`, `Zoom, workspace ${n}!`],
    [`Workspace ${words(n)}!`, `Zoom! Workspace ${words(n)}.`, `Off to workspace ${words(n)}!`],
  ]);
const theme = (dark: boolean): Act =>
  one(
    'run_shell',
    {
      command: `dms ipc call theme ${dark ? 'dark' : 'light'}`,
      why: `Switch the theme to ${dark ? 'dark' : 'light'}.`,
    },
    dark
      ? [
          ['Thème sombre.', 'Thème sombre, ambiance grotte !', 'Lumières éteintes, thème sombre.'],
          ['Dark theme.', 'Dark theme, cave mode!', 'Lights out, dark theme.'],
          ['Dark theme, spooky!', 'Cave mode on!', 'Lights out!'],
        ]
      : [
          ['Thème clair.', 'Thème clair, tout brille !', 'Bonjour soleil, thème clair.'],
          ['Light theme.', 'Light theme, everything shines!', 'Hello sunshine, light theme.'],
          ['Light theme, bright!', 'Hello sunshine!', 'Everything shines!'],
        ],
  );

// The best lines of a list for what the user named: those with the word, or those whose kind matches (casque: a
// headset...). Empty: none fits.
const KINDS: [RegExp, RegExp][] = [
  [
    /casque|[eé]couteurs?|headphones?|headset|earbuds/i,
    /WH-|WF-|buds|airpods|headphone|headset|casque|bose|jabra|QC\d|bluez/i,
  ],
  [/manette|controller|gamepad/i, /controller|manette|gamepad|xbox|dualsense|dualshock|8bitdo/i],
  [/souris|mouse/i, /mouse|souris|MX (Master|Anywhere)/i],
  [/clavier|keyboard/i, /keyboard|clavier|keys/i],
  [/enceintes?|haut-parleurs?|speakers?/i, /speaker|enceinte|haut-parleur|jbl|sonos|soundlink|analog/i],
  [/hdmi|t[eé]l[eé]|tv|[eé]cran|screen|monitor/i, /hdmi|displayport|monitor/i],
];
export function best<T>(items: T[], name: (x: T) => string, asked: string): T[] {
  const word = asked.replace(/\s+(bluetooth|bt)$/i, '').trim();
  const direct = items.filter((x) => name(x).toLowerCase().includes(word.toLowerCase()));
  if (direct.length) return direct;
  const kind = KINDS.find(([said]) => said.test(word));
  return kind ? items.filter((x) => kind[1].test(name(x))) : [];
}

// bluetooth status lines: "AA:BB:CC:DD:EE:FF<TAB>Name<TAB>connected|not connected<TAB>80%"
const devices = (text: string) =>
  [...text.matchAll(/^((?:[0-9A-F]{2}:){5}[0-9A-F]{2})\t([^\t\n]+)/gim)].map((m) => ({ address: m[1], name: m[2] }));
// audio_output list lines: "* name<TAB>description" (the default one starred)
const sinks = (text: string) =>
  [...text.matchAll(/^[* ] ?(\S+)\t(.+)$/gm)].map((m) => ({ name: m[1], description: m[2].trim() }));
// wifi list lines (nmcli -t IN-USE,SSID,SIGNAL,SECURITY): "*:Maison:78:WPA2", " :Livebox:64:WPA2"
const networks = (text: string) =>
  [...text.matchAll(/^[* ]?:([^:\n]+):(\d+):/gm)]
    .map((m) => ({ ssid: m[1], signal: Number(m[2]) }))
    .sort((a, b) => b.signal - a.signal);
// list_apps lines: "id<TAB>Name"
const apps = (text: string) => [...text.matchAll(/^(\S+)\t(.+)$/gm)].map((m) => ({ id: m[1], name: m[2].trim() }));

// Wi-Fi: a network by name (with its password if given); no name: the networks around and a question; a fixed
// address: the gateway is asked first (the model sets it up with the answer)
const wifi =
  (ssid?: string, password?: string, ip?: string): Act =>
  async (lang, call) => {
    if (ip) {
      const net = ip.replace(/\.\d+$/, '');
      return pick(lang, [
        `Pour l'IP fixe ${ip}${ssid ? ` sur ${ssid}` : ''}, quelle passerelle (l'adresse de ta box, souvent ${net}.1 ou ${net}.254) ? Je mettrai le masque /24.`,
        `For the fixed IP ${ip}${ssid ? ` on ${ssid}` : ''}, which gateway (your router's address, often ${net}.1 or ${net}.254)? I will use a /24 mask.`,
        'Which gateway should BMO use? It is on my screen.',
      ]);
    }
    if (!ssid) {
      const r = await call('wifi', { action: 'list' });
      const names = [...new Set(networks(r.text).map((n) => n.ssid))].slice(0, 5);
      if (!r.ok || !names.length) return null;
      return pick(lang, [
        `Quel réseau ? Je vois : ${names.join(', ')}.`,
        `Which network? I see: ${names.join(', ')}.`,
        'Which network? They are on my screen.',
      ]);
    }
    return one('wifi', { action: 'connect', ssid, ...(password ? { password } : {}) }, [
      [`Connecté à ${ssid}.`, `Et hop, connecté à ${ssid} !`, `${ssid} : c'est bon, on est connectés.`],
      [`Connected to ${ssid}.`, `Boop, connected to ${ssid}!`, `${ssid}: we are online.`],
      ['Connected!', 'We are online!', 'BMO found the internet!'],
    ])(lang, call);
  };

// A paired Bluetooth device by name or kind (mon casque); two that fit: a question
const device =
  (asked: string): Act =>
  async (lang, call) => {
    const r = await call('bluetooth', { action: 'status' });
    const fit = best(devices(r.text), (d) => d.name, asked);
    if (!r.ok || !fit.length) return null;
    if (fit.length > 1)
      return pick(lang, [
        `Lequel : ${fit.map((d) => d.name).join(' ou ')} ?`,
        `Which one: ${fit.map((d) => d.name).join(' or ')}?`,
        'Which one? They are on my screen.',
      ]);
    const name = fit[0].name;
    return one('bluetooth', { action: 'connect', address: fit[0].address }, [
      [`${name} connecté.`, `${name} connecté, on est copains !`, `Et hop, ${name} connecté !`],
      [`${name} connected.`, `${name} connected, we are pals now!`, `Boop, ${name} connected!`],
      ['Connected!', 'We are pals now!', 'Connected, friend!'],
    ])(lang, call);
  };

// Where the sound goes: the only output that fits
const output =
  (asked: string): Act =>
  async (lang, call) => {
    const r = await call('audio_output', { action: 'list' });
    const fit = best(sinks(r.text), (s) => `${s.name} ${s.description}`, asked);
    if (!r.ok || fit.length !== 1) return null;
    const to = fit[0].description;
    return one('audio_output', { action: 'set', name: fit[0].name }, [
      [`Le son sort sur ${to}.`, `Hop, le son passe sur ${to}.`],
      [`Sound goes to ${to}.`, `Boop, sound now plays on ${to}.`],
      ['Sound switched!', 'The sound moved!'],
    ])(lang, call);
  };

// An app by name: the only one that fits, else the model
const app =
  (name: string): Act =>
  async (lang, call) => {
    const r = await call('list_apps', { query: name });
    const list = apps(r.text);
    const lower = name.toLowerCase();
    const exact = list.filter((a) => a.name.toLowerCase() === lower || a.id.toLowerCase() === lower);
    const found = exact.length === 1 ? exact[0] : list.length === 1 ? list[0] : null;
    if (!r.ok || !found) return null;
    const n = found.name;
    return one('open_app', { id: found.id }, [
      [`J'ouvre ${n}.`, `${n}, ça arrive !`, `Et hop, ${n} !`],
      [`Opening ${n}.`, `${n}, coming right up!`, `Boop, ${n}!`],
      [`Opening ${n}!`, `${n}, coming right up!`, `Here comes ${n}!`],
    ])(lang, call);
  };

// a file, a folder, a page, a thing (une sauvegarde) or a sentence is not an app's name
const appName = (s: string) =>
  /[/\\:]|^(un|une|des|mon|ma|mes)\s|\b(fichier|dossier|page|site|lien|file|folder|link|et|and|puis|then)\b/i.test(s) ||
  s.split(/\s+/).length > 3
    ? null
    : s.trim();

const MOVE_WORDS: [RegExp, Move][] = [
  [/^(backflips?|saltos? arri[eè]re|back ?flips?)$/i, 'backflip'],
  [/^(frontflips?|saltos?(?: avant)?|front ?flips?)$/i, 'frontflip'],
  [/^(roues?|cartwheels?)$/i, 'cartwheel'],
  [/^(sauts?|jumps?)$/i, 'jump'],
  [/^(pirouettes?|toupies?|spins?)$/i, 'spin'],
  [/^(danses?|dances?)$/i, 'dance'],
  [/^(r[eé]v[eé]rences?|bows?)$/i, 'bow'],
];
const moveOf = (what: string, times?: string): Act | null => {
  const move = MOVE_WORDS.find(([re]) => re.test(what.trim()))?.[1];
  return move ? act(move, Number(times ?? 1)) : null;
};
const WIDGET_WORDS: [RegExp, Widget][] = [
  [/audio|son|sound/i, 'audio'],
  [/r[eé]seau|wi-?fi|bluetooth|network/i, 'network'],
  [/[eé]cran|luminosit[eé]|screen|brightness/i, 'screen'],
  [/batterie|[eé]nergie|battery|power/i, 'power'],
];
const widgetOf = (what: string): Act | null => {
  const name = WIDGET_WORDS.find(([re]) => re.test(what))?.[1];
  return name ? widget(name) : null;
};

// ── The phrasings ──

const IP = '((?:\\d{1,3}\\.){3}\\d{1,3})';
const OFF_FR = /^(coupe|d[eé]sactive|[eé]teins|arr[eê]te|ferme|enl[eè]ve)/i;
type Rule = [QuickLang, RegExp, (m: RegExpMatchArray) => Act | null];
const R = (lang: QuickLang, re: string, make: Rule[2]): Rule => [lang, new RegExp(`^(?:${re})$`, 'iu'), make];
const on = (s?: string) => /^(on|enable)$/i.test(s ?? '');

const RULES: Rule[] = [
  // Bluetooth and Wi-Fi on or off (off for Wi-Fi asks the user in the tool: it can cut BMO off)
  R(
    'fr',
    '(coupe|d[eé]sactive|[eé]teins|arr[eê]te|ferme|active|allume|r[eé]active|rallume|mets)\\s+(?:le\\s+)?(bluetooth|wi-?fi)',
    (m) => radio(m[2], !OFF_FR.test(m[1])),
  ),
  R(
    'en',
    '(?:(?:turn|switch)\\s+(on|off)\\s+(?:the\\s+)?(bluetooth|wi-?fi)|(?:turn|switch)\\s+(?:the\\s+)?(bluetooth|wi-?fi)\\s+(on|off)|(enable|disable)\\s+(?:the\\s+)?(bluetooth|wi-?fi))',
    (m) => radio(m[2] ?? m[3] ?? m[6], on(m[1] ?? m[4] ?? m[5])),
  ),
  // The volume: a value, or a step up or down
  R(
    'fr',
    '(?:(?:mets|r[eè]gle|passe)\\s+(?:le\\s+)?(?:son|volume)\\s+(?:[aà]|sur)|(?:son|volume)\\s+(?:[aà]\\s+)?)\\s*(\\d{1,3})\\s*(?:%|pour\\s*cent)?',
    (m) => volume(pct(m[1])),
  ),
  R('en', '(?:set\\s+)?(?:the\\s+)?volume\\s+(?:to\\s+|at\\s+)?(\\d{1,3})\\s*(?:%|percent)?', (m) => volume(pct(m[1]))),
  R(
    'fr',
    '(monte|augmente|baisse|diminue)\\s+(?:le\\s+)?(?:son|volume)(?:\\s+un\\s+peu)?|(?:un\\s+peu\\s+)?(plus|moins)\\s+fort',
    (m) => louder(/^(monte|augmente|plus)/i.test(m[1] ?? m[2])),
  ),
  R('en', '(?:turn\\s+(?:it|the\\s+volume|the\\s+sound)\\s+(up|down)|volume\\s+(up|down)|(louder|quieter))', (m) =>
    louder(/^(up|louder)$/i.test(m[1] ?? m[2] ?? m[3])),
  ),
  // The music
  R(
    'fr',
    '(?:mets\\s+(?:la\\s+musique\\s+|le\\s+son\\s+)?en\\s+pause|pause(?:\\s+la\\s+musique)?|(?:stop(?:pe)?|arr[eê]te)\\s+la\\s+musique)',
    () => pause(true),
  ),
  // bare "reprends" or "stop" may be about him, not the music: the model reads those
  R('fr', '(?:(?:reprends|relance|remets)\\s+(?:la\\s+)?musique|lecture)', () => pause(false)),
  R(
    'fr',
    '(?:(?:passe\\s+(?:[aà]\\s+)?)?(?:la\\s+)?(?:chanson|musique|piste|morceau|titre)\\s+(suivante?|pr[eé]c[eé]dente?)|(suivante?|pr[eé]c[eé]dente?)|zappe)',
    (m) => skip(!/^pr/i.test(m[1] ?? m[2] ?? '')),
  ),
  R('en', '(pause|play|resume)(?:\\s+(?:the\\s+)?music)?|(stop)\\s+(?:the\\s+)?music', (m) =>
    pause(/^(pause|stop)$/i.test(m[1] ?? m[2])),
  ),
  R('en', '(next|previous|skip)(?:\\s+(?:this\\s+)?(?:song|track))?', (m) => skip(!/^previous$/i.test(m[1]))),
  // The screen
  R(
    'fr',
    "(?:(?:mets|r[eè]gle|passe|baisse|monte)\\s+(?:la\\s+)?)?luminosit[eé](?:\\s+de\\s+l'[eé]cran)?\\s+(?:[aà]|sur)\\s+(\\d{1,3})\\s*(?:%|pour\\s*cent)?",
    (m) => brightness(pct(m[1])),
  ),
  R('en', '(?:set\\s+)?(?:the\\s+)?brightness\\s+(?:to\\s+|at\\s+)?(\\d{1,3})\\s*(?:%|percent)?', (m) =>
    brightness(pct(m[1])),
  ),
  R(
    'fr',
    '(active|allume|mets|d[eé]sactive|coupe|[eé]teins|enl[eè]ve)\\s+(?:le\\s+|la\\s+)?(?:mode|filtre|lumi[eè]re)\\s+(?:de\\s+)?nuit',
    (m) => night(!OFF_FR.test(m[1])),
  ),
  R('en', '(?:turn\\s+(on|off)|(enable|disable))\\s+(?:the\\s+)?night\\s+(?:mode|light)', (m) =>
    night(on(m[1] ?? m[2])),
  ),
  // The power profile
  R(
    'fr',
    "(?:(?:passe|mets)(?:\\s+le\\s+pc)?\\s+en\\s+)?mode\\s+([eé]conomie(?:\\s+d'[eé]nergie)?|[eé]co|performances?|[eé]quilibr[eé])",
    (m) => power(/^[eé]co/i.test(m[1]) ? 'power-saver' : /^perf/i.test(m[1]) ? 'performance' : 'balanced'),
  ),
  R('en', '(?:switch\\s+to\\s+|set\\s+|use\\s+)?(power[\\s-]?saver|performance|balanced)\\s+(?:mode|profile)', (m) =>
    power(/saver/i.test(m[1]) ? 'power-saver' : m[1].toLowerCase()),
  ),
  // Do not disturb (the notifications category may ask a card)
  R(
    'fr',
    '(active|mets|allume|d[eé]sactive|coupe|enl[eè]ve|arr[eê]te)\\s+(?:le\\s+)?(?:mode\\s+)?ne\\s+pas\\s+d[eé]ranger',
    (m) => dnd(!OFF_FR.test(m[1])),
  ),
  // the notifications cut: do not disturb on
  R('fr', '(?:coupe|d[eé]sactive|bloque)\\s+(?:les\\s+)?notifs?(?:ications)?', () => dnd(true)),
  R('en', '(?:turn\\s+(on|off)|(enable|disable))\\s+do\\s+not\\s+disturb', (m) => dnd(on(m[1] ?? m[2]))),
  // His cards
  R(
    'fr',
    "(?:montre|affiche|ouvre)(?:-moi)?\\s+(?:les\\s+|la\\s+)?(?:r[eé]glages|param[eè]tres|carte|contr[oô]les)\\s+(?:du\\s+|de\\s+l'|de\\s+la\\s+|des\\s+)?(audio|son|r[eé]seau|wi-?fi|bluetooth|[eé]cran|luminosit[eé]|batterie|[eé]nergie)",
    (m) => widgetOf(m[1]),
  ),
  R(
    'en',
    'show\\s+(?:me\\s+)?(?:the\\s+)?(audio|sound|network|wi-?fi|bluetooth|screen|brightness|battery|power)\\s+(?:card|settings|controls)',
    (m) => widgetOf(m[1]),
  ),
  // His moves
  R('fr', '(?:fais|fait)(?:-nous)?\\s+(?:une|un|des|(\\d)|)\\s*(.+?)(?:\\s+(\\d)\\s+fois)?', (m) =>
    moveOf(m[2], m[1] ?? m[3]),
  ),
  R('en', 'do\\s+(?:a\\s+|an\\s+|(\\d)\\s+)?(.+?)(?:\\s+(\\d)\\s+times)?', (m) => moveOf(m[2], m[1] ?? m[3])),
  // niri's workspaces, DMS's theme
  R(
    'fr',
    '(?:va|passe|aller|bascule)\\s+(?:sur|au|[aà])\\s+(?:le\\s+)?(?:bureau|espace(?:\\s+de\\s+travail)?)\\s+(?:n[°o]\\s*)?(\\d{1,2})',
    (m) => workspace(Number(m[1])),
  ),
  R('en', '(?:go|switch)\\s+to\\s+(?:workspace|desktop)\\s+(\\d{1,2})', (m) => workspace(Number(m[1]))),
  R(
    'fr',
    '(?:(?:passe|mets)\\s+(?:le\\s+)?(?:th[eè]me|mode)\\s+(?:en\\s+)?|(?:th[eè]me|mode)\\s+)(sombre|fonc[eé]|clair)',
    (m) => theme(!/^clair$/i.test(m[1])),
  ),
  R('en', '(?:switch\\s+to\\s+|use\\s+)?(dark|light)\\s+(?:mode|theme)', (m) => theme(/^dark$/i.test(m[1]))),
  // Wi-Fi
  R(
    'fr',
    `(?:connecte|branche)(?:-toi|-moi)?\\s+(?:moi\\s+)?(?:au|[aà]\\s+la|sur\\s+le|sur\\s+la)?\\s*(?:wi-?fi|r[eé]seau)(?:\\s+(.+?))?(?:\\s+avec\\s+(?:le\\s+)?(?:mot\\s+de\\s+passe|mdp|code|cl[eé])\\s+(\\S+))?(?:\\s+(?:et\\s+|avec\\s+)?(?:l['’]\\s*)?(?:ip|adresse(?:\\s+ip)?)(?:\\s+fixe)?\\s+${IP})?`,
    (m) => wifi(m[1], m[2], m[3]),
  ),
  R(
    'en',
    `connect\\s+(?:me\\s+)?to\\s+(?:the\\s+)?(?:wi-?fi|network)(?:\\s+(.+?))?(?:\\s+with\\s+(?:the\\s+)?(?:password|key)\\s+(\\S+))?(?:\\s+(?:and\\s+|with\\s+)?(?:the\\s+)?(?:fixed\\s+|static\\s+)?(?:ip|address)\\s+${IP})?`,
    (m) => wifi(m[1], m[2], m[3]),
  ),
  // A paired Bluetooth device
  R(
    'fr',
    '(?:connecte|branche)(?:-moi)?\\s+(?:mon|ma|mes|le|la|les)\\s+(.{2,30}?)(?:\\s+(?:en\\s+)?bluetooth)?',
    (m) => (/wi-?fi|r[eé]seau/i.test(m[1]) ? null : device(m[1])),
  ),
  R('en', 'connect\\s+(?:my|the)\\s+(.{2,30}?)(?:\\s+(?:via\\s+|over\\s+)?bluetooth)?', (m) =>
    /wi-?fi|network/i.test(m[1]) ? null : device(m[1]),
  ),
  // Where the sound goes
  R(
    'fr',
    "(?:mets|passe|envoie)\\s+(?:le\\s+)?son\\s+(?:sur|dans|vers)\\s+(?:le\\s+|la\\s+|les\\s+|l'|mon\\s+|mes\\s+)?(.{2,30})",
    (m) => output(m[1]),
  ),
  R(
    'en',
    '(?:play|send|switch)\\s+(?:the\\s+)?(?:sound|audio)\\s+(?:to|on|through)\\s+(?:the\\s+|my\\s+)?(.{2,30})',
    (m) => output(m[1]),
  ),
  // An app by name
  R('fr', "(?:ouvre|lance|d[eé]marre)(?:-moi)?\\s+(?:l'appli(?:cation)?\\s+|le\\s+|la\\s+|l')?(.{2,40})", (m) => {
    const name = appName(m[1]);
    return name ? app(name) : null;
  }),
  R('en', '(?:open|launch|start)\\s+(?:the\\s+)?(?:app\\s+)?(.{2,40})', (m) => {
    const name = appName(m[1]);
    return name ? app(name) : null;
  }),
];

// What the user said, without the polite words around the order
export function clean(text: string): string {
  return text
    .trim()
    .replace(/[.!…\s]+$/u, '')
    .replace(/^(?:(?:hey\s+|h[eé]\s+)?bmo\s*[,:]?\s*)/iu, '')
    .replace(/^(?:s'il\s+te\s+pla[iî]t|stp|please|peux-tu|tu\s+peux|can\s+you|could\s+you)\s*[,:]?\s*/iu, '')
    .replace(/\s*[,:]?\s*(?:s'il\s+te\s+pla[iî]t|stp|please|merci|thanks)$/iu, '')
    .trim();
}

// The quick command a message is, or null for the model. A question ("?") is never one. reply: Settings › Reply
// language; auto writes in the language of the order. rand picks among a reply's lines.
export function matchQuick(text: string, reply: Lang = 'auto', rand: () => number = Math.random): Quick | null {
  const t = clean(text);
  if (!t || t.includes('?') || t.length > 120) return null;
  for (const [said, re, make] of RULES) {
    const m = t.match(re);
    const run = m ? make(m) : null;
    if (!run) continue;
    const lang = reply === 'auto' ? said : reply;
    return {
      lang,
      run: async (call) => {
        const said = await run(lang, call);
        return said && { screen: choose(said.screen, rand), say: choose(said.say, rand) };
      },
    };
  }
  return null;
}
