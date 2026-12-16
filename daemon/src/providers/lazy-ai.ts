// An AI SDK brain made at its first use: the Vercel AI SDK (about 90 ms and 34 MB to load) stays out of a daemon
// whose brain is the claude CLI. Until then its saved exchanges are kept, and forgotten, as the brain would.

import type { ToolSet } from 'ai';
import type { AiSaved, AiSdkBrain, Endpoint } from './ai-sdk.ts';
import type { ProviderDef } from './registry.ts';
import type { Brain, Turn, TurnEnd, TurnEvents } from './types.ts';

type Deps = { endpoint: () => Promise<Endpoint>; tools: () => Promise<ToolSet> };

export class LazyAiBrain implements Brain {
  private brain: AiSdkBrain | null = null;
  private loading: Promise<AiSdkBrain> | null = null;
  private readonly def: ProviderDef;
  private readonly deps: Deps;
  private saved: Partial<AiSaved> | null | undefined;

  constructor(def: ProviderDef, deps: Deps, saved?: Partial<AiSaved> | null) {
    this.def = def;
    this.deps = deps;
    this.saved = saved;
  }

  private load(): Promise<AiSdkBrain> {
    this.loading ??= import('./ai-sdk.ts').then((m) => {
      this.brain = new m.AiSdkBrain(this.def, this.deps, this.saved);
      return this.brain;
    });
    return this.loading;
  }

  async run(turn: Turn, events: TurnEvents): Promise<TurnEnd> {
    return (await this.load()).run(turn, events);
  }

  reset(): void | Promise<void> {
    if (this.brain) return this.brain.reset();
    this.saved = { exchanges: [] };
  }

  forget(at: number): boolean {
    if (this.brain) return this.brain.forget(at);
    // an older file kept plain messages: no exchange to drop, the conversation starts anew
    if (this.saved && !Array.isArray(this.saved.exchanges)) return false;
    if (this.saved?.exchanges) this.saved = { exchanges: this.saved.exchanges.filter((x) => x.at !== at) };
    return true;
  }

  snapshot(): unknown {
    return this.brain ? this.brain.snapshot() : this.saved;
  }

  warm(turn: Pick<Turn, 'model' | 'instructions' | 'fast'>): void {
    // only the built-in local AI does anything when warmed: the others load at their first turn
    if (this.def.managed)
      this.load().then(
        (b) => b.warm(turn),
        () => {},
      );
  }

  close(): void {
    this.brain?.close();
  }
}
