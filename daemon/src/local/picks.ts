// The models Settings › Local AI suggests, measured with BMO's own prompt and tools on an RTX 5080 (llama.cpp b12977,
// 2026-12-13): tool calls right out of 16, French from 1 to 5, the VRAM taken with a 32k context, the first word
// with a cold 6-7k-token prompt and the words a second. picks() marks the ones that fit this PC and the best one.
import type { Hardware } from './hardware.ts';

export type Entry = {
  id: string;
  // what models.ts pulls ("owner/repo" or "owner/repo:QUANT")
  ref: string;
  name: string;
  about: string;
  // the download, and what it takes in (V)RAM once loaded
  bytes: number;
  needMiB: number;
  vision: boolean;
  tools: number;
  french: number;
  coldMs: number;
  tps: number;
  license: string;
  // router: the small fast model for the automatic routing and the direct commands, never the main pick
  role?: 'router';
};
export type Pick = Entry & { fits: boolean; best: boolean };

const GB = 1e9;
export const ENTRIES: Entry[] = [
  {
    id: 'gemma-4-12b-it-qat-q4_0',
    ref: 'google/gemma-4-12B-it-qat-q4_0-gguf',
    name: 'Gemma 4 12B',
    about: 'Every tool call right, natural French, sees and reads pictures.',
    bytes: 7.16 * GB,
    needMiB: 8450,
    vision: true,
    tools: 16,
    french: 5,
    coldMs: 1290,
    tps: 90,
    license: 'Apache 2.0',
  },
  {
    id: 'Qwen3.5-9B-Q4_K_M',
    ref: 'unsloth/Qwen3.5-9B-GGUF:Q4_K_M',
    name: 'Qwen 3.5 9B',
    about: 'Fast and good with tools; French a little stiff.',
    bytes: 6.6 * GB,
    needMiB: 7200,
    vision: true,
    tools: 14,
    french: 4,
    coldMs: 970,
    tps: 137,
    license: 'Apache 2.0',
  },
  {
    id: 'Ministral-3-14B-Instruct-2512-Q4_K_M',
    ref: 'mistralai/Ministral-3-14B-Instruct-2512-GGUF:Q4_K_M',
    name: 'Ministral 3 14B',
    about: 'The liveliest French, but it sometimes says it acted without calling the tool.',
    bytes: 9.12 * GB,
    needMiB: 11400,
    vision: true,
    tools: 12,
    french: 5,
    coldMs: 1390,
    tps: 86,
    license: 'Apache 2.0',
  },
  {
    id: 'Qwen3.5-4B-Q4_K_M',
    ref: 'ggml-org/Qwen3.5-4B-GGUF:Q4_K_M',
    name: 'Qwen 3.5 4B',
    about: 'Small and quick: the pick for a laptop or a small graphics card.',
    bytes: 3.4 * GB,
    needMiB: 4400,
    vision: true,
    tools: 13,
    french: 3,
    coldMs: 550,
    tps: 194,
    license: 'Apache 2.0',
  },
  {
    id: 'gemma-4-E4B_q4_0-it',
    ref: 'google/gemma-4-E4B-it-qat-q4_0-gguf',
    name: 'Gemma 4 E4B',
    about: 'Good French for its size, but often writes tool calls instead of making them.',
    bytes: 6.14 * GB,
    needMiB: 4600,
    vision: true,
    tools: 8,
    french: 4,
    coldMs: 360,
    tps: 188,
    license: 'Apache 2.0',
  },
  {
    id: 'Qwen3.5-2B-Q4_K_M',
    ref: 'unsloth/Qwen3.5-2B-GGUF:Q4_K_M',
    name: 'Qwen 3.5 2B',
    about: 'For 8 GB of RAM: it runs, but misses half the tool calls.',
    bytes: 1.95 * GB,
    needMiB: 2700,
    vision: true,
    tools: 8,
    french: 2,
    coldMs: 290,
    tps: 407,
    license: 'Apache 2.0',
  },
  {
    id: 'LFM3-1.7B-Q4_K_M',
    ref: 'LiquidAI/LFM3-1.7B-GGUF:Q4_K_M',
    name: 'LFM3 1.7B',
    about: 'Tiny and very fast: for sorting requests and one-step commands, not for chatting.',
    bytes: 1.1 * GB,
    needMiB: 1650,
    vision: false,
    tools: 10,
    french: 2,
    coldMs: 220,
    tps: 432,
    license: 'LFM Open License 1.0',
    role: 'router',
  },
];

// The memory a model may take: a graphics card's own less what the desktop and BMO's voice keep; on a shared GPU or
// the CPU, 40 % of the RAM, and only small models (a cold prompt there takes 10 s and more per 4B parameters).
export function picks(hw: Hardware, entries = ENTRIES): Pick[] {
  const card = [...hw.gpus].filter((g) => !g.shared).sort((a, b) => b.vramMiB - a.vramMiB)[0];
  const budget = card ? card.vramMiB - 2500 : hw.ramMiB * 0.4;
  const fits = (e: Entry) => e.needMiB <= budget && (!!card || e.needMiB <= 5000);
  const score = (e: Entry) => e.tools * 2 + e.french;
  const best = entries.filter((e) => fits(e) && !e.role).sort((a, b) => score(b) - score(a))[0];
  return entries.map((e) => ({ ...e, fits: fits(e), best: e === best }));
}
