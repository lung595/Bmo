// The providers BMO knows: their names, what they need (a key, a URL), and the AI SDK model for each one.
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { PROVIDERS, type ProviderId } from '../../../shared/protocol.ts';

export type ProviderDef = {
  id: ProviderId;
  name: string;
  kind: 'cli' | 'api' | 'local';
  // a key is required (the local ones take one if the server wants it)
  needsKey: boolean;
  defaultUrl: string;
  // the daemon runs its server (local/): no key, no URL
  managed?: boolean;
};

export const PROVIDER_DEFS: Record<ProviderId, ProviderDef> = {
  claude: { id: 'claude', name: 'Claude subscription', kind: 'cli', needsKey: false, defaultUrl: '' },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    kind: 'api',
    needsKey: true,
    defaultUrl: 'https://api.anthropic.com/v1',
  },
  openai: { id: 'openai', name: 'OpenAI', kind: 'api', needsKey: true, defaultUrl: 'https://api.openai.com/v1' },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    kind: 'api',
    needsKey: true,
    defaultUrl: 'https://openrouter.ai/api/v1',
  },
  llama: { id: 'llama', name: 'Local AI', kind: 'local', needsKey: false, defaultUrl: '', managed: true },
  ollama: { id: 'ollama', name: 'Ollama', kind: 'local', needsKey: false, defaultUrl: 'http://localhost:11434/v1' },
  lmstudio: {
    id: 'lmstudio',
    name: 'LM Studio',
    kind: 'local',
    needsKey: false,
    defaultUrl: 'http://localhost:1234/v1',
  },
  custom: { id: 'custom', name: 'Custom server', kind: 'local', needsKey: false, defaultUrl: '' },
};

export const isProvider = (p: unknown): p is ProviderId => PROVIDERS.includes(p as ProviderId);

// "OpenAI · gpt-5", for a reply that says who answered
export const label = (p: ProviderId, model: string): string => `${PROVIDER_DEFS[p].name} · ${model}`;

// The chat-completions endpoint for OpenAI too: every GPT chat model has it, and it is the format every
// local server speaks
export function languageModel(p: ProviderId, model: string, key: string, url: string): LanguageModel {
  const baseURL = url.replace(/\/+$/, '');
  if (p === 'anthropic') return createAnthropic({ apiKey: key, baseURL })(model);
  if (p === 'openai') return createOpenAI({ apiKey: key, baseURL }).chat(model);
  return createOpenAICompatible({
    name: p,
    baseURL,
    includeUsage: true,
    ...(key ? { apiKey: key } : {}),
    ...(p === 'openrouter'
      ? { headers: { 'HTTP-Referer': 'https://github.com/lung595/heyBMO', 'X-Title': 'heyBMO' } }
      : {}),
  })(model);
}
