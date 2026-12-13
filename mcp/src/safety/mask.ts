// Secrets taken out of what a tool hands back to the model (a command's output, a file read): private keys, API
// keys and tokens, AWS keys, JWTs, passwords in settings or URLs, card numbers. Each becomes a visible marker,
// "[masked: API key]", so the model knows something was there and the user sees why.

const m = (what: string) => `[masked: ${what}]`;

// Luhn's checksum, so only numbers shaped like real cards are masked
function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const RULES: [RegExp, string | ((...a: string[]) => string)][] = [
  [/-----BEGIN ((?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?(?:-----END \1-----|$)/g, () => m('private key')],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}/g, () => m('API key')],
  [/\bsk-(?:proj-|or-v1-|svcacct-)?[A-Za-z0-9_-]{20,}/g, () => m('API key')],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/g, () => m('GitHub token')],
  [/\bgithub_pat_[A-Za-z0-9_]{40,}/g, () => m('GitHub token')],
  [/\bglpat-[A-Za-z0-9_-]{20,}/g, () => m('GitLab token')],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, () => m('AWS key')],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, () => m('API key')],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, () => m('Slack token')],
  [/\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,}/g, () => m('API key')],
  [/\bhf_[A-Za-z0-9]{30,}\b/g, () => m('API key')],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, () => m('token')],
  [/\b(Bearer|Basic)(\s+)[A-Za-z0-9._~+/=-]{16,}/g, (_, kind, sp) => `${kind}${sp}${m('token')}`],
  // a password in a URL: scheme://user:password@host
  [/\b([a-z][a-z0-9+.-]{0,30}:\/\/[^\s:/@]+:)[^\s@/]+@/gi, (_, head) => `${head}${m('password')}@`],
  // name = value settings and JSON fields whose name says secret
  [
    /\b([A-Za-z0-9_-]{0,100}?(?:pass(?:word|wd|phrase)?|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|auth[_-]?key|psk)(?:[_-][A-Za-z0-9]+)?)(["']?\s*[:=]\s*)(["']?)([^\s"',;]{6,})\3/gi,
    (_, name, sep, q, value) =>
      value.startsWith('[masked')
        ? `${name}${sep}${q}${value}${q}`
        : `${name}${sep}${q}${m(/pass|pwd|psk/i.test(name) ? 'password' : 'secret')}${q}`,
  ],
  [
    /\b(?:\d[ -]?){12,18}\d\b/g,
    (s) => {
      const d = s.replace(/[ -]/g, '');
      return d.length >= 13 && d.length <= 19 && /^[3-6]/.test(d) && luhn(d) ? m('card number') : s;
    },
  ],
];

export function maskSecrets(text: string): string {
  let out = text;
  for (const [re, by] of RULES) out = out.replace(re, by as (...a: string[]) => string);
  return out;
}
