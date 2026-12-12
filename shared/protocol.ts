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
// context used of the model's window (0: unknown). unpriced: the model's price is unknown, the cost is not shown;
// estimated: the server gave no token counts, these are guessed from the text
export type Stats = {
  in: number;
  out: number;
  cost: number;
  conv: number;
  tps: number;
  ctx: number;
  window: number;
  unpriced?: boolean;
  estimated?: boolean;
};

// ── Brains ──

// The backends BMO can think with: the `claude` CLI on the user's subscription, three APIs with a key, and
// OpenAI-compatible servers on the PC (Ollama, LM Studio, any other URL: llama.cpp, vLLM...)
export const PROVIDERS = ['claude', 'anthropic', 'openai', 'openrouter', 'ollama', 'lmstudio', 'custom'] as const;
export type ProviderId = (typeof PROVIDERS)[number];
// A provider as the settings show it. key: the mask of its saved key ("•••• 1a2b"), '' without one;
// url: its base URL (the local ones); ready: it has what it needs to answer (a key, a URL)
export type ProviderInfo = {
  id: ProviderId;
  name: string;
  kind: 'cli' | 'api' | 'local';
  needsKey: boolean;
  key: string;
  url: string;
  defaultUrl: string;
  ready: boolean;
};
// A model of a provider. tools and vision: true, false, or null while unknown; window: its context in tokens
// (0: unknown); price: $ per million tokens in and out, null when unknown (0 for local models)
export type ModelInfo = {
  provider: ProviderId;
  id: string;
  name: string;
  about: string;
  tools: boolean | null;
  vision: boolean | null;
  window: number;
  price: { in: number; out: number } | null;
};
// Settings › Model › tools for one model: what was found, or forced on or off
export type ToolsOverride = 'auto' | 'on' | 'off';
export type ModelRef = { provider: ProviderId; model: string };
// Off by default: when on, a request that fails goes to the next brain of the chain
export type Failover = { on: boolean; chain: ModelRef[] };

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

// One message of the timeline, as saved and as sent in `history`. at: ms since the epoch
export type Message = {
  role: 'user' | 'bmo';
  text: string;
  at: number;
  stats?: Stats;
  cmds?: Cmd[];
  // on a user message: the cards shown, what changed during the exchange, the tools used, the pictures by path
  widgets?: string[];
  changes?: string[];
  tools?: string[];
  images?: string[];
  // on a bmo message: the brain that answered ("OpenAI · gpt-5"), when failover had to pick another one
  by?: string;
};

// ── Client → daemon ──

export type ClientMessage =
  // the chat or `heybmo "…"`: a message; images are absolute paths; look is the chat's Motion
  | { type: 'say'; text: string; images?: string[]; look?: Look }
  | { type: 'reset' }
  // another brain, speed or reply language: the next message resumes the conversation with it
  | { type: 'set'; provider?: ProviderId; model?: string; fast?: boolean; chatLang?: Lang }
  // stop the reply that streams: what came so far stays
  | { type: 'abort' }
  // Settings › Provider: a key goes to the keyring (never back out), a local server's URL, a check of both
  | { type: 'setKey'; provider: ProviderId; key: string }
  | { type: 'clearKey'; provider: ProviderId }
  | { type: 'setUrl'; provider: ProviderId; url: string }
  | { type: 'testProvider'; provider: ProviderId }
  // Settings › Model: every model of a provider (refresh: ask it again), pin one to the chat's menu, force its tools
  | { type: 'models'; provider: ProviderId; refresh?: boolean }
  | { type: 'pin'; provider: ProviderId; model: string; on: boolean }
  | { type: 'toolsOverride'; provider: ProviderId; model: string; value: ToolsOverride }
  | { type: 'failover'; on?: boolean; chain?: ModelRef[] }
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
  // the brain and its settings; models: the chat's menu (the pinned models and the current one, grouped by
  // provider in PROVIDERS order); pins: the pinned ones; tools: the current model can use the PC tools
  | {
      type: 'config';
      provider: ProviderId;
      model: string;
      fast: boolean;
      chatLang: Lang;
      tools: boolean;
      models: ModelInfo[];
      pins: ModelRef[];
      providers: ProviderInfo[];
      overrides: Record<string, ToolsOverride>;
      failover: Failover;
    }
  // to the client that asked: a provider's models (error: why the list could not be fetched, the cache is shown),
  // and the result of a test
  | { type: 'models'; provider: ProviderId; models: ModelInfo[]; error?: string }
  | { type: 'tested'; provider: ProviderId; ok: boolean; message: string }
  // a turn: the message as shown, the words as they come, each tool used, then the end
  | { type: 'user'; text: string; at: number }
  | { type: 'delta'; text: string }
  | { type: 'tool'; name: string }
  | { type: 'done'; text: string; stats?: Stats; cmds: Cmd[]; by?: string }
  // fix: what would solve it (the brain's settings), for a button next to the message
  | { type: 'error'; message: string; fix?: 'settings' }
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
