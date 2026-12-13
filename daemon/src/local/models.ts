// The built-in local AI's models: GGUF files from Hugging Face, one folder per model under llama/models, named by the
// model's id (llama-server's router serves each folder under its name), with its vision projector (mmproj) beside it.
// Asked by repo ("unsloth/Qwen3.5-9B-GGUF", ":Q4_K_M" for a quant) or by a file's URL; each file is checked against
// the sha256 Hugging Face publishes, resumed after a cut, and only named once whole.
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { download, type Progress } from './download.ts';

const hf = () => process.env.BMO_HF_URL || 'https://huggingface.co';

export type Ref = { repo: string; quant?: string; file?: string };
export type HfFile = { path: string; size: number; sha256: string | null };
export type Local = { id: string; repo: string; bytes: number; vision: boolean; complete: boolean };

const REPO = /^[\w.-]{1,96}\/[\w.-]{1,96}$/;
const ID = /^[\w.-]{1,160}$/;
// with no quant asked: the first one the repo has
const QUANTS = ['Q4_K_M', 'Q4_0', 'Q4_K_S', 'IQ4_XS', 'IQ4_NL', 'Q4_K_XL', 'Q5_K_M', 'Q6_K', 'Q8_0'];
const SHARD = /-(\d{5})-of-(\d{5})\.gguf$/;

export function parseRef(text: string): Ref | null {
  const t = text.trim();
  const url = /^https:\/\/huggingface\.co\/([\w.-]+\/[\w.-]+)\/(?:blob|resolve)\/main\/([\w./-]+\.gguf)(?:\?.*)?$/.exec(
    t,
  );
  if (url) return REPO.test(url[1]) && !url[2].split('/').includes('..') ? { repo: url[1], file: url[2] } : null;
  const [repo, quant, ...rest] = t.split(':');
  if (rest.length || !REPO.test(repo) || (quant !== undefined && !/^[\w.-]{1,40}$/.test(quant))) return null;
  return quant ? { repo, quant } : { repo };
}

// A model's id: its file's name without the shard number and .gguf
export const idOf = (path: string) =>
  basename(path)
    .replace(SHARD, '')
    .replace(/\.gguf$/, '');

const isProjector = (p: string) => /mmproj/i.test(basename(p));
// draft heads (MTP) and importance matrices are not models to chat with
const isWeights = (p: string) => !isProjector(p) && !/(^|[-_])mtp[-_]|imatrix/i.test(basename(p));
const hasQuant = (p: string, q: string) =>
  new RegExp(`(^|[-_.])${q.replace(/[.]/g, '\\.')}([-_.]|$)`, 'i').test(basename(p));

// The files to fetch for a ref: the weights (every shard of them) and the best projector, or null
export function choose(files: HfFile[], ref: Ref): { model: HfFile[]; mmproj: HfFile | null } | null {
  const ggufs = files.filter((f) => f.path.endsWith('.gguf') && !f.path.split('/').includes('..'));
  const weights = ggufs.filter((f) => isWeights(f.path));
  let main: HfFile | undefined;
  if (ref.file) main = weights.find((f) => f.path === ref.file);
  else if (ref.quant) {
    const q = ref.quant;
    main = weights.filter((f) => hasQuant(f.path, q)).sort((a, b) => a.path.localeCompare(b.path))[0];
  } else
    for (const q of QUANTS) {
      main = weights.filter((f) => hasQuant(f.path, q)).sort((a, b) => a.path.localeCompare(b.path))[0];
      if (main) break;
    }
  if (!main) main = ref.file || ref.quant ? undefined : [...weights].sort((a, b) => a.size - b.size)[0];
  if (!main) return null;
  const shard = SHARD.exec(main.path);
  const prefix = main.path.replace(SHARD, '');
  const model = shard ? weights.filter((f) => f.path.replace(SHARD, '') === prefix && SHARD.test(f.path)) : [main];
  const projectors = ggufs.filter((f) => isProjector(f.path));
  const mmproj = ['Q8_0', 'F16', 'BF16', 'F32'].map((q) => projectors.find((f) => hasQuant(f.path, q))).find(Boolean);
  return { model, mmproj: mmproj ?? projectors[0] ?? null };
}

export async function listRepo(repo: string, signal?: AbortSignal): Promise<HfFile[]> {
  if (!REPO.test(repo)) throw new Error('A Hugging Face repo looks like owner/name.');
  const r = await fetch(`${hf()}/api/models/${repo}/tree/main?recursive=true`, {
    signal: signal ?? AbortSignal.timeout(20000),
  });
  if (r.status === 404 || r.status === 401) throw new Error(`Hugging Face has no public repo ${repo}.`);
  if (!r.ok) throw new Error(`Hugging Face answered ${r.status}.`);
  const items = (await r.json()) as { type?: string; path?: string; size?: number; lfs?: { oid?: string } }[];
  return items
    .filter((i) => i.type === 'file' && typeof i.path === 'string')
    .map((i) => ({
      path: String(i.path),
      size: Number(i.size) || 0,
      sha256: /^[0-9a-f]{64}$/.test(i.lfs?.oid ?? '') ? (i.lfs?.oid as string) : null,
    }));
}

// Fetches a model into a staging folder, then moves it among the models once whole (so the router never serves half
// a model); returns its id. Files already whole are kept.
export async function pull(
  dirs: { models: string; staging: string },
  ref: Ref,
  o: { progress?: Progress; signal?: AbortSignal } = {},
): Promise<string> {
  const pick = choose(await listRepo(ref.repo, o.signal), ref);
  if (!pick) throw new Error(`No GGUF model${ref.quant ? ` in ${ref.quant}` : ''} in ${ref.repo}.`);
  const id = idOf(pick.model[0].path);
  if (!ID.test(id)) throw new Error('That model has a name BMO cannot use.');
  const folder = join(dirs.staging, id);
  await mkdir(folder, { recursive: true });
  const files = [...pick.model, ...(pick.mmproj ? [pick.mmproj] : [])];
  const total = files.reduce((n, f) => n + f.size, 0);
  let before = 0;
  for (const f of files) {
    // the projector's name says mmproj first, as the router looks for it
    const name =
      f === pick.mmproj && !/^mmproj/i.test(basename(f.path)) ? `mmproj-${basename(f.path)}` : basename(f.path);
    const dest = join(folder, name);
    if ((await stat(dest).catch(() => null))?.size !== f.size)
      await download(`${hf()}/${ref.repo}/resolve/main/${f.path.split('/').map(encodeURIComponent).join('/')}`, dest, {
        sha256: f.sha256 ?? undefined,
        progress: (done) => o.progress?.(before + done, total),
        signal: o.signal,
      });
    before += f.size;
  }
  await writeFile(
    join(folder, 'model.json'),
    JSON.stringify({ repo: ref.repo, files: files.map((f) => f.path), verified: files.every((f) => f.sha256) }),
  );
  await mkdir(dirs.models, { recursive: true });
  await rm(join(dirs.models, id), { recursive: true, force: true });
  await rename(folder, join(dirs.models, id));
  return id;
}

// Every file under a folder, in bytes
export async function bytesIn(path: string): Promise<number> {
  const s = await stat(path).catch(() => null);
  if (!s) return 0;
  if (!s.isDirectory()) return s.size;
  let n = 0;
  for (const e of await readdir(path)) n += await bytesIn(join(path, e));
  return n;
}

export async function list(dir: string): Promise<Local[]> {
  const out: Local[] = [];
  for (const id of (await readdir(dir).catch(() => [])).filter((d) => ID.test(d)).sort()) {
    const names = await readdir(join(dir, id)).catch(() => null);
    if (!names) continue;
    const meta = await readFile(join(dir, id, 'model.json'), 'utf8').then(JSON.parse, () => null);
    out.push({
      id,
      repo: typeof meta?.repo === 'string' ? meta.repo : '',
      bytes: await bytesIn(join(dir, id)),
      vision: names.some((n) => isProjector(n) && n.endsWith('.gguf')),
      // model.json is written last: without it a download is still going or was cut
      complete: !!meta && !names.some((n) => n.endsWith('.part')),
    });
  }
  return out;
}

export async function remove(dir: string, id: string): Promise<void> {
  if (!ID.test(id) || id === '.' || id === '..') throw new Error('No such model.');
  await rm(join(dir, id), { recursive: true, force: true });
}
