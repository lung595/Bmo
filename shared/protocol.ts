// The daemon's socket protocol: JSON lines over $XDG_RUNTIME_DIR/heybmo.sock, one object per line.
// The single source of truth for what the daemon (daemon/src), its clients (the chat in qml/chat, the
// `heybmo` command) and the MCP server's tools (mcp/src) say to each other. QML cannot import this file:
// qml/chat/Client.qml follows it by hand, so a change here goes there too.

// ── Vocabulary ──

// Settings › Motion, as the chat and bmo_act name it
export const LOOKS = ['smooth', 'spiderverse'] as const;
export type Look = (typeof LOOKS)[number];
// Settings › Reply language and Dictation language
export const LANGS = ['fr', 'en', 'auto'] as const;
export type Lang = (typeof LANGS)[number];
// The named moves bmo_act can ask for
export const MOVES = [
  'spin',
  'jump',
  'dance',
  'wave',
  'nod',
  'shake',
  'backflip',
  'frontflip',
  'cartwheel',
  'bow',
  'shrug',
  'sleep',
  'look_around',
  'celebrate',
  'recharge',
  'fart',
] as const;
export type Move = (typeof MOVES)[number];
// His faces
export const MOODS = ['happy', 'surprised', 'tired', 'content', 'wink'] as const;
export type Mood = (typeof MOODS)[number];
// Settings › Voice: never, only to answer a dictated message, or always (gags and falls speak unless off)
export const VOICE_MODES = ['off', 'dictation', 'always'] as const;
export type VoiceMode = (typeof VOICE_MODES)[number];
// His mouth shapes while he speaks: lips shut (m, b, p), open (a), round (o, u, w), wide (e, i and most
// consonants), lower lip on the teeth (f, v), and at rest between phrases
export const VISEMES = ['rest', 'closed', 'open', 'round', 'wide', 'fv'] as const;
export type Viseme = (typeof VISEMES)[number];
// The live cards under his screen
export const WIDGETS = ['network', 'audio', 'screen', 'power'] as const;
export type Widget = (typeof WIDGETS)[number];

// A move of his own: t in seconds, then any of the numbers (radians, or body heights for lift) and a mood
export type Key = {
  t: number;
  turn?: number;
  flip?: number;
  roll?: number;
  lift?: number;
  lean?: number;
  armL?: number;
  armR?: number;
  mood?: Mood;
};

// A reply's numbers: tokens in and out, this reply's and the conversation's cost in $, tokens a second,
// context used of the model's window
export type Stats = { in: number; out: number; cost: number; conv: number; tps: number; ctx: number; window: number };

// What a tool asked or ran during a turn; out is what it printed (kept in the history, not sent with cmd)
export type CmdState = 'ask' | 'running' | 'done' | 'denied';
export type Cmd = {
  id: string;
  title: string;
  command: string;
  why: string;
  admin: boolean;
  kind: string;
  state: CmdState;
  code?: number;
  out: string;
};

// One message of the timeline, as saved and as sent in `history`. at: ms since the epoch; a user message's at
// names its exchange (the question and BMO's reply)
export type Message = {
  role: 'user' | 'bmo';
  text: string;
  at: number;
  stats?: Stats;
  cmds?: Cmd[];
  // on a user message: the cards shown, what changed during the exchange, the tools used, the pictures by path,
  // the claude session it was asked in (a new one: a new conversation in the timeline)
  widgets?: string[];
  changes?: string[];
  tools?: string[];
  images?: string[];
  session?: string;
  // on a bmo message: the reply was cut short (the daemon or claude died mid-reply); text is what came
  interrupted?: boolean;
};

export type Model = { id: string; name: string; about: string };

// ── Client → daemon ──

export type ClientMessage =
  // the chat or `heybmo "…"`: a message; images are absolute paths; look is the chat's Motion; dictated: it came
  // from the mic (Voice › Dictation speaks the reply)
  | { type: 'say'; text: string; images?: string[]; look?: Look; dictated?: boolean }
  // erase the whole timeline (reset: the same, its old name), or one exchange by its question's at
  | { type: 'clear' }
  | { type: 'reset' }
  | { type: 'delete'; at: number }
  // another model, speed or reply language: the next message resumes the conversation with it (during a reply,
  // at its end). voice applies at once, even during a reply
  | { type: 'set'; model?: string; fast?: boolean; chatLang?: Lang; voice?: VoiceMode }
  // BMO says a line of a gag or a fall aloud (English), unless Voice is off; hush: he goes quiet at once
  | { type: 'speak'; text: string }
  | { type: 'hush' }
  // Space held in the chat: start (lang: the Dictation language), stop and transcribe, or cancel
  | { type: 'listen'; on: true; lang?: Lang }
  | { type: 'listen'; on: false }
  | { type: 'listen'; cancel: true }
  // bmo_act: relayed to every client, checked
  | { type: 'act'; move?: string; mood?: string; keys?: unknown; look?: string }
  // a tool asks the human (the card in the chat), then streams what its command prints
  | { type: 'ask'; id: string; title: string; detail: string; why?: string; admin?: boolean; kind?: string }
  | { type: 'out'; id: string; text: string }
  | { type: 'ran'; id: string; code: number }
  // the chat answers an ask, or stops a running command
  | { type: 'answer'; id: string; yes: boolean }
  | { type: 'stop'; id: string }
  // show_widget; the user kept their value against a change (from a card); what changed in the exchange at `at`
  | { type: 'widget'; name: Widget }
  | { type: 'override'; key: string; value: string | number | boolean }
  | { type: 'changes'; at: number; changes: string[] };

// ── Daemon → clients ──

export type ServerEvent =
  // on connect: the timeline, and a reply still streaming (busy, its text and its commands so far)
  | { type: 'history'; messages: Message[]; busy?: boolean; reply?: string; cmds?: Cmd[] }
  // voiceReady: Piper is installed (scripts/install-voice.sh)
  | {
      type: 'config';
      model: string;
      fast: boolean;
      chatLang: Lang;
      models: Model[];
      voice: VoiceMode;
      voiceReady: boolean;
    }
  // a turn: the message as shown, the words as they come, each tool used, then the end
  | { type: 'user'; text: string; at: number; session: string }
  | { type: 'delta'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'done'; text: string; stats?: Stats; cmds: Cmd[] }
  | { type: 'error'; message: string }
  // an exchange was erased (after `clear`, `history` comes with none); busy: a reply still runs
  | { type: 'deleted'; at: number; busy: boolean }
  // his voice: speaking or not, and each sentence's mouth shapes as it plays. at: when its sound starts (ms since
  // the epoch, the daemon's clock, which is the chat's); shapes: [ms from at, shape]; len: its length in ms
  | { type: 'speaking'; on: boolean }
  | { type: 'mouth'; at: number; shapes: [number, Viseme][]; len: number }
  // a bare greeting in Spider-Verse, now and then: BMO's hey face
  | { type: 'hey' }
  | { type: 'act'; move: Move | ''; mood: Mood | ''; keys?: Key[]; look?: Look }
  // the dictation: recording or not, the level every 40 ms, the mic warning, what whisper heard
  | { type: 'listen'; on: boolean }
  | { type: 'level'; rms: number; peak: number }
  | { type: 'warn'; warn: 'low' | 'clip' | null }
  | { type: 'heard'; text: string }
  // an ask relayed to the chat (and to a chat that connects later) until it is answered
  | { type: 'ask'; id: string; title: string; detail: string; why: string; admin: boolean; kind: string }
  | { type: 'answered'; id: string }
  // each change to a command of this turn, and what it prints as it prints
  | { type: 'cmd'; cmd: Omit<Cmd, 'out'> }
  | { type: 'out'; id: string; text: string }
  | { type: 'widget'; name: Widget }
  | { type: 'override'; key: string; value: string };

// Sent to one client only: the answer to its ask (the tool), or the chat's Stop for its command
export type ToolEvent = { type: 'answer'; id: string; yes: boolean } | { type: 'stop'; id: string };
