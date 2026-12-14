// Settings › Local AI in the daemon: llama.cpp's engine (install, update, remove), the models (fetch, delete, disk
// use), the memory setting, this PC's hardware and the picks that fit it (the catalogue, catalogue.ts), each model's
// own speed here (bench.ts), and the router that serves the models to the `llama` brain (runner.ts). One job at a time
// (an install, a download or a check), which can be stopped; its state goes to the chats as a `local` event after
// each change, a few times a second while a download runs.
import { rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import type { LocalState, ModelInfo, ServerEvent } from '../../../shared/protocol.ts';
import { LLAMA_DIR } from '../config.ts';
import type { EngineHooks } from '../install/installer.ts';
import { du } from '../install/prefill.ts';
import { BrainError } from '../providers/types.ts';
import { bench, type Measured, readMeasured, saveMeasured, weightsOf } from './bench.ts';
import { Catalogues } from './catalogue.ts';
import { type Engine, install, installed, latestBuild, uninstall } from './engine.ts';
import { detect, type Hardware, pickBackends } from './hardware.ts';
import { type Local, list, parseRef, pull, remove } from './models.ts';
import { device, type Entry, picks, type Speed } from './picks.ts';
import { CONTEXT, type Memory, Runner } from './runner.ts';

export class LocalAI {
  // set by the server: where the state goes
  emit: (ev: ServerEvent) => void = () => {};
  private readonly dir: string;
  private readonly memory: () => Memory;
  private readonly setMemory: (m: Memory) => void;
  // the local models the brain uses (the main one, the routing one): none when it is not the local AI
  private readonly inUse: () => string[];
  private readonly runner: Runner;
  // set by the server: a reply runs (the model is not taken from under it)
  busy: () => boolean = () => false;
  // a chat shows (the Island, the window): in the island mode, the models stay loaded while it does
  private shown = false;
  private release: ReturnType<typeof setTimeout> | undefined;
  // read when Settings › Local AI first asks (nvidia-smi takes a moment): not at each daemon start
  private hw: Promise<Hardware> | null = null;
  private engine: Engine | null = null;
  private list: Local[] = [];
  private readonly catalogue: Catalogues;
  private entries: Entry[] = [];
  private measured: Record<string, Measured> = {};
  // the newest llama.cpp build, once asked ('' before)
  private latest = '';
  private job: LocalState['job'] = null;
  private stopJob: AbortController | null = null;
  private error = '';
  private lastEmit = 0;

  constructor(o: {
    memory: () => Memory;
    setMemory: (m: Memory) => void;
    inUse: () => string[];
    dir?: string;
  }) {
    this.dir = o.dir ?? LLAMA_DIR;
    this.memory = o.memory;
    this.setMemory = o.setMemory;
    this.inUse = o.inUse;
    this.catalogue = new Catalogues(join(this.dir, 'catalogue.json'));
    this.runner = new Runner({
      engine: () => this.engine,
      models: join(this.dir, 'models'),
      memory: this.memory,
      log: join(this.dir, 'llama-server.log'),
    });
  }

  async load(hw?: Hardware): Promise<void> {
    if (hw) this.hw = Promise.resolve(hw);
    this.engine = await installed(this.dir);
    this.list = await list(join(this.dir, 'models'));
    this.entries = (await this.catalogue.get()).entries;
    this.measured = await readMeasured(join(this.dir, 'bench.json'));
  }

  // each model's speed measured here with the engine installed now
  private speeds(): Record<string, Speed> {
    const out: Record<string, Speed> = {};
    for (const [id, m] of Object.entries(this.measured))
      if (m.build === this.engine?.build) out[id] = { tps: m.tps, coldMs: m.coldMs };
    return out;
  }

  // installed, with a model to answer
  ready(): boolean {
    return !!this.engine && this.list.some((m) => m.complete);
  }

  // the daemon stays up: a download runs, or a model is kept loaded (always, or island while a chat is open)
  awake(): boolean {
    const keep = this.memory().keep;
    return !!this.job || (this.runner.running() && (keep === 'always' || (keep === 'island' && this.shown)));
  }

  // A chat shows, or none does any more. island: the models in use load as it opens and leave the memory once it
  // closed and no reply runs (the server stops: the VRAM and the RAM come back)
  open(on: boolean): void {
    this.shown = on;
    clearTimeout(this.release);
    if (this.memory().keep !== 'island') return;
    if (on) {
      this.warm();
      return;
    }
    const release = () => {
      if (this.shown) return;
      if (this.busy()) this.release = setTimeout(release, 5000).unref();
      else this.runner.stop();
    };
    release();
  }

  async url(): Promise<string> {
    if (!this.engine) throw new BrainError('down', 'The local AI is not installed yet: Settings › Local AI.');
    if (!this.ready())
      throw new BrainError('model', 'The local AI has no model yet: fetch one in Settings › Local AI.');
    // a reply wins over a speed check: one model in memory at a time
    if (this.job?.kind === 'check') this.stopJob?.abort();
    return this.runner.url();
  }

  // The models in use, loaded now so the first message does not wait for them: always (as the daemon starts) and
  // island (as a chat opens)
  warm(): void {
    const keep = this.memory().keep;
    if (!this.ready() || !(keep === 'always' || (keep === 'island' && this.shown))) return;
    for (const model of this.inUse()) this.runner.load(model).catch(() => {});
  }

  info(id: string): ModelInfo {
    const e = this.entries.find((x) => x.id === id);
    return {
      provider: 'llama',
      id,
      name: e?.name ?? id,
      about: e?.about ?? '',
      tools: true,
      vision: this.list.find((m) => m.id === id)?.vision ?? e?.vision ?? null,
      window: CONTEXT,
      price: { in: 0, out: 0 },
    };
  }

  models(): ModelInfo[] {
    return this.list.filter((m) => m.complete).map((m) => this.info(m.id));
  }

  test(): { ok: boolean; message: string } {
    if (!this.engine) return { ok: false, message: 'The local AI is not installed: Settings › Local AI.' };
    const n = this.models().length;
    return {
      ok: n > 0,
      message: `llama.cpp ${this.engine.version} (${this.engine.build}, ${this.engine.backend}): ${n} model${n === 1 ? '' : 's'}.`,
    };
  }

  hardware(): Promise<Hardware> {
    this.hw ??= detect();
    return this.hw;
  }

  // Settings › System › Dependencies: the same engine as Local AI's Install button, its progress to the installer
  // (which runs one job at a time too), and Remove everything BMO downloaded (the engine and its models)
  installHooks(): EngineHooks {
    return {
      installed: () => !!this.engine,
      install: async (signal, progress) => {
        if (this.job) throw new Error('Local AI is downloading something: wait for it to end.');
        this.engine = await install(this.dir, await this.hardware(), { progress, signal });
        this.runner.stop();
        await this.changed(true);
      },
      remove: () => this.handle({ action: 'remove' }),
      removeAll: async () => {
        this.stopJob?.abort();
        this.runner.stop();
        await rm(this.dir, { recursive: true, force: true });
        this.engine = null;
        this.list = [];
        await this.changed(true);
      },
      bytes: async () => {
        const s = await this.state();
        return s.disk;
      },
    };
  }

  async state(): Promise<LocalState> {
    const hw = await this.hardware();
    const card = [...hw.gpus].filter((g) => !g.shared).sort((a, b) => b.vramMiB - a.vramMiB)[0] ?? hw.gpus[0];
    const e = this.engine;
    const cat = await this.catalogue.get();
    // GitHub's list once a day, in the background: the page gets it with the next state
    if (Date.now() - cat.checked > 24 * 3600 * 1000)
      this.catalogue.refresh().then(async () => {
        const now = await this.catalogue.get();
        if (now.date !== cat.date || now.source !== cat.source) {
          this.entries = now.entries;
          await this.changed(true);
        }
      });
    const d = device(hw);
    const speeds = this.speeds();
    const free = await statfs(this.dir)
      .catch(() => statfs(join(this.dir, '..')))
      .then(
        (s) => s.bavail * s.bsize,
        () => 0,
      );
    return {
      engine: e
        ? {
            build: e.build,
            version: e.version,
            backend: e.backend,
            devices: e.devices,
            notice: e.notice,
            latest: this.latest,
          }
        : null,
      hardware: {
        gpu: card?.name ?? '',
        vramMiB: card?.vramMiB ?? 0,
        shared: card?.shared ?? false,
        ramMiB: hw.ramMiB,
        cores: hw.cores,
        backends: pickBackends(hw),
        device: d.kind,
        gbs: d.gbs,
        budgetMiB: d.budgetMiB,
      },
      models: this.list.map((m) => ({ ...m, speed: speeds[m.id] ?? null })),
      picks: picks(hw, cat.entries, speeds),
      catalogue: { date: cat.date, source: cat.source },
      disk: {
        engine: (await du(join(this.dir, 'engine'))) + (await du(join(this.dir, 'downloads', 'engine'))),
        models: (await du(join(this.dir, 'models'))) + (await du(join(this.dir, 'downloads', 'models'))),
        free,
      },
      memory: this.memory(),
      job: this.job,
      running: this.runner.running(),
      error: this.error,
    };
  }

  async handle(m: Record<string, unknown>): Promise<void> {
    switch (m.action) {
      case 'install':
        return this.run('install', 'llama.cpp', async (signal, progress) => {
          this.engine = await install(this.dir, await this.hardware(), { progress, signal });
          this.runner.stop();
        });
      case 'remove':
        if (this.job) return this.fail('Wait for the download going on to end.');
        this.runner.stop();
        await uninstall(this.dir);
        this.engine = null;
        break;
      case 'pull': {
        const ref = parseRef(String(m.ref ?? ''));
        if (!ref) return this.fail('A model is named owner/name (":Q4_K_M" for a quant) or by its Hugging Face URL.');
        // one of the catalogue's: its pinned weights only
        const sha256 = this.entries.find((x) => x.ref === String(m.ref).trim())?.sha256;
        let id = '';
        await this.run('pull', String(m.ref).trim(), async (signal, progress) => {
          const dirs = { models: join(this.dir, 'models'), staging: join(this.dir, 'downloads', 'models') };
          id = await pull(dirs, ref, { progress, signal, sha256 });
          // the router reads the folder when it starts
          this.runner.stop();
        });
        if (id) await this.check(id);
        return;
      }
      case 'check':
        return this.check(String(m.model ?? ''));
      case 'latest':
        this.latest = await latestBuild().then(
          (r) => r.tag,
          (e) => {
            this.error = `GitHub did not answer: ${e.message}`;
            return '';
          },
        );
        break;
      case 'delete':
        this.runner.stop();
        await remove(join(this.dir, 'models'), String(m.model ?? '')).catch((e) => this.fail(e.message));
        break;
      case 'cancel':
        this.stopJob?.abort();
        return;
      case 'memory': {
        const keep = m.keep === 'island' || m.keep === 'onUse' || m.keep === 'always' ? m.keep : this.memory().keep;
        const idle = Number(m.idleMin);
        const idleMin = Number.isFinite(idle) ? Math.min(120, Math.max(1, Math.round(idle))) : this.memory().idleMin;
        this.setMemory({ keep, idleMin });
        // the server gets the new idle time at its next start
        this.runner.stop();
        this.warm();
        break;
      }
    }
    this.list = await list(join(this.dir, 'models'));
    await this.changed(true);
  }

  // This PC's speed for a model (bench.ts): not while a reply runs (it waits for it), with llama-server stopped so a
  // single model takes the memory; the models in use load again after
  async check(id: string): Promise<void> {
    const engine = this.engine;
    const weights = await weightsOf(join(this.dir, 'models', id));
    if (!engine || !weights || !this.list.some((m) => m.id === id && m.complete)) return;
    await this.run('check', id, async (signal) => {
      while (this.busy()) {
        await new Promise((r) => setTimeout(r, 2000));
        if (signal.aborted) return;
      }
      this.runner.stop();
      // a check that fails (a slow processor past its time) leaves the estimate: nothing to fix for the user
      const s = await bench(engine.dir, weights, signal).catch((e) => {
        if (!signal.aborted) console.error(`bmo: the speed check of ${id} failed: ${e.message}`);
        return null;
      });
      if (!s) return;
      this.measured = {
        ...(await readMeasured(join(this.dir, 'bench.json'))),
        [id]: { ...s, build: engine.build, at: Date.now() },
      };
      await saveMeasured(join(this.dir, 'bench.json'), this.measured);
    });
    this.warm();
  }

  close(): void {
    clearTimeout(this.release);
    this.stopJob?.abort();
    this.runner.stop();
  }

  private async fail(message: string): Promise<void> {
    this.error = message;
    await this.changed(true);
  }

  private async changed(now = false): Promise<void> {
    if (!now && Date.now() - this.lastEmit < 250) return;
    this.lastEmit = Date.now();
    this.emit({ type: 'local', local: await this.state() });
  }

  private async run(
    kind: 'install' | 'pull' | 'check',
    ref: string,
    work: (signal: AbortSignal, progress: (done: number, total: number) => void) => Promise<void>,
  ): Promise<void> {
    if (this.job) return this.fail('Wait for the download going on to end.');
    const stop = new AbortController();
    this.stopJob = stop;
    this.job = { kind, ref, done: 0, total: 0 };
    this.error = '';
    await this.changed(true);
    try {
      await work(stop.signal, (done, total) => {
        this.job = { kind, ref, done, total };
        this.changed();
      });
    } catch (e) {
      this.error = stop.signal.aborted ? '' : (e as Error).message;
    } finally {
      this.job = null;
      this.stopJob = null;
      this.list = await list(join(this.dir, 'models'));
      await this.changed(true);
    }
  }
}
