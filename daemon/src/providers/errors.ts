// A backend's failure in a few words the user can act on ("OpenAI refused the key", "Ollama is not running at
// …"), with no key in them, whatever the error carried.
import type { ProviderDef } from './registry.ts';
import { BrainError } from './types.ts';

// What an error says, through its causes and retries: the HTTP status, a network code, a message
function dig(e: unknown): { status: number; code: string; message: string; aborted: boolean } {
  let status = 0;
  let code = '';
  let message = '';
  let aborted = false;
  const seen = new Set<unknown>();
  // biome-ignore lint/suspicious/noExplicitAny: errors of every library, read field by field
  let x: any = e;
  while (x && typeof x === 'object' && !seen.has(x)) {
    seen.add(x);
    if (x.name === 'AbortError' || x.name === 'TimeoutError') aborted = true;
    status ||= Number(x.statusCode ?? x.status) || 0;
    code ||= typeof x.code === 'string' ? x.code : '';
    if (!message && typeof x.responseBody === 'string') {
      try {
        const b = JSON.parse(x.responseBody);
        message = String(b?.error?.message ?? b?.message ?? b?.error ?? '');
      } catch {
        message = x.responseBody;
      }
    }
    message ||= typeof x.message === 'string' ? x.message : '';
    x = x.lastError ?? x.cause;
  }
  return { status, code, message, aborted };
}

// No secret in a text: the key itself, and anything that looks like one
export function scrub(text: string, key = ''): string {
  let t = key ? text.split(key).join('••••') : text;
  t = t.replace(/\b(sk|rk|pk)-[A-Za-z0-9_-]{8,}/g, '••••').replace(/Bearer\s+\S+/gi, 'Bearer ••••');
  return t;
}

const NET_DOWN = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET'];
const TIMEOUT = ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'];

export function explain(e: unknown, p: ProviderDef, o: { url: string; model: string; key: string }): BrainError {
  if (e instanceof BrainError) return e;
  const { status, code, message, aborted } = dig(e);
  const name = p.name;
  const local = p.kind === 'local';
  const said = scrub(message, o.key).replace(/\s+/g, ' ').trim().slice(0, 160);
  if (status === 401 || status === 403)
    return new BrainError(
      'auth',
      local
        ? `${name} at ${o.url} refused the request (${status}): it may need a key.`
        : `${name} refused the key (${status}). Check it in Settings › Provider.`,
    );
  if (status === 429)
    return new BrainError('quota', `${name} says too many requests or no credit left (429). ${said}`.trim());
  if (status === 404)
    return new BrainError(
      'model',
      o.model && (/model/i.test(said) || !local)
        ? `${name} does not know the model "${o.model}". Pick another one in the menu.`
        : `Nothing answers at ${o.url} (404). Check the URL in Settings › Provider.`,
    );
  if (status >= 500) return new BrainError('server', `${name} had a problem on its side (${status}). Try again soon.`);
  if (status >= 400) return new BrainError('input', `${name} refused the request (${status}): ${said}`);
  if (NET_DOWN.includes(code) || /fetch failed|ECONNREFUSED|Cannot connect/i.test(message))
    return new BrainError(
      'down',
      local ? `${name} is not running at ${o.url}.` : `Cannot reach ${name}: is the network down?`,
    );
  if (TIMEOUT.includes(code) || /timed? ?out/i.test(message))
    return new BrainError('down', `${name} took too long to answer.`);
  if (aborted) return new BrainError('aborted', 'Stopped.');
  return new BrainError('server', `${name}: ${said || 'the reply failed'}`);
}
