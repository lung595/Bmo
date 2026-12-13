// What one command of a line does, by its program and options: safe (it only reads: runs without a card), ask (it
// may change something: a card, and the user may always allow its kind), or strict (a card every time: admin, a
// shell or interpreter, a wrapper, a destructive program, or a write hidden in a reading program's options, like
// find -delete or journalctl --vacuum-time). Unknown programs ask. The key names the kind for Always allow: the
// program, plus its subcommand for the tools that have them ("git status", "systemctl restart").
import { NEVER_ALWAYS, ruleOk } from '../../../shared/trust.ts';

export type Verdict = 'safe' | 'ask' | 'strict';
// recurse: the folders a recursive reader searches (checked as a whole); notPaths: words that are patterns
export type Check = { v: Verdict; key: string; why: string; recurse?: string[]; notPaths?: Set<number> };

const SAFE: Verdict = 'safe';
const ASK: Verdict = 'ask';
const STRICT: Verdict = 'strict';
type R = { v: Verdict; why?: string; recurse?: string[]; notPaths?: Set<number> };
const safe = (): R => ({ v: SAFE });
const ask = (why: string): R => ({ v: ASK, why });
const strict = (why: string): R => ({ v: STRICT, why });

// A short option word (-abc) holding one of the letters; the letters of a bundle are all checked, values included
const shortHas = (a: string[], letters: string) =>
  a.some((x) => /^-[^-]/.test(x) && [...x.slice(1)].some((c) => letters.includes(c)));
// A long option (--name or --name=value), getopt_long's unambiguous prefixes included: --vac matches --vacuum-time
const longHas = (a: string[], names: string[]) =>
  a.some((x) => {
    if (!x.startsWith('--') || x === '--') return false;
    const n = x.slice(2).split('=')[0];
    return names.some((m) => m.startsWith(n));
  });
const hasWord = (a: string[], words: string[]) => a.some((x) => words.includes(x));

// The words that are not options, skipping the values of the options that take one as the next word
function operands(a: string[], valued: string[] = []): string[] {
  const out: string[] = [];
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    if (x === '--') {
      out.push(...a.slice(i + 1));
      break;
    }
    if (x.startsWith('-') && x !== '-') {
      if (valued.includes(x)) i++;
      continue;
    }
    out.push(x);
  }
  return out;
}

// The prefix of a full name it abbreviates (nmcli c → connection, ip a → address)
const expand = (word: string | undefined, names: string[]): string | null =>
  word ? (names.find((n) => n === word) ?? names.find((n) => n.startsWith(word)) ?? null) : null;

// Programs that only read, whatever their options
const READERS = new Set([
  'uptime',
  'whoami',
  'id',
  'groups',
  'nproc',
  'arch',
  'uname',
  'lscpu',
  'lspci',
  'lsusb',
  'lsmem',
  'lsblk',
  'findmnt',
  'free',
  'df',
  'du',
  'ls',
  'stat',
  'wc',
  'head',
  'tail',
  'cat',
  'tac',
  'nl',
  'cut',
  'tr',
  'column',
  'fold',
  'fmt',
  'numfmt',
  'seq',
  'basename',
  'dirname',
  'realpath',
  'readlink',
  'pwd',
  'which',
  'whereis',
  'type',
  'echo',
  'printf',
  'true',
  'false',
  'cal',
  'ps',
  'pgrep',
  'pidof',
  'lsmod',
  'vmstat',
  'iostat',
  'mpstat',
  'w',
  'who',
  'users',
  'last',
  'lastlog',
  'md5sum',
  'sha1sum',
  'sha224sum',
  'sha256sum',
  'sha384sum',
  'sha512sum',
  'b2sum',
  'cksum',
  'cmp',
  'comm',
  'od',
  'strings',
  'getconf',
  'locale',
  'test',
  'expr',
  'jq',
  'lsof',
  'tty',
  'logname',
  'hostid',
  'getfacl',
  'lsattr',
  'fc-list',
  'xdg-user-dir',
  'lsns',
  'lslogins',
  'sleep',
  'grep',
  'egrep',
  'fgrep',
]);

// The tools whose first operand is a subcommand: it joins the key
const MULTI = new Set([
  'systemctl',
  'nmcli',
  'dnf',
  'dnf5',
  'yum',
  'git',
  'flatpak',
  'ip',
  'wpctl',
  'pactl',
  'playerctl',
  'loginctl',
  'timedatectl',
  'hostnamectl',
  'localectl',
  'rpm-ostree',
  'apt',
  'apt-get',
  'docker',
  'podman',
  'kubectl',
  'npm',
  'pnpm',
  'yarn',
  'cargo',
  'snap',
  'bluetoothctl',
  'powerprofilesctl',
  'brightnessctl',
  'busctl',
  'gsettings',
  'resolvectl',
  'tailscale',
  'netbird',
  'fwupdmgr',
  'coredumpctl',
  'udisksctl',
  'systemd-analyze',
  'machinectl',
  'homectl',
  'bootctl',
  'gh',
  'firewall-cmd',
  'mpc',
  'distrobox',
  'niri',
  'dms',
]);

// Options of the multi tools that take the next word as their value (so it is not taken for the subcommand)
const VALUED: Record<string, string[]> = {
  systemctl: ['-t', '-p', '-P', '-n', '-o', '-H', '-M', '-s', '--type', '--property', '--state', '--lines', '--output'],
  nmcli: ['-f', '-g', '-m', '-c', '-e', '-w', '--fields', '--get-values', '--mode', '--colors', '--escape', '--wait'],
  git: ['-C', '-c', '--git-dir', '--work-tree', '--namespace'],
  playerctl: ['-p', '-i', '-f', '--player', '--ignore-player', '--format'],
  dnf: ['-c', '-x', '--config', '--setopt', '--repo', '--releasever', '--installroot', '--exclude'],
  ip: ['-n', '-netns', '-b', '-batch', '-rc', '-rcvbuf', '-l', '-loops', '-f', '-family'],
  pactl: ['-s', '--server', '-n', '--client-name'],
  brightnessctl: ['-d', '-c', '--device', '--class'],
  journalctl: [],
};
VALUED.dnf5 = VALUED.dnf;
VALUED.yum = VALUED.dnf;

// Read-only subcommands of the tools with subcommands
const SUBS: Record<string, string[]> = {
  systemctl: [
    'status',
    'is-active',
    'is-enabled',
    'is-failed',
    'is-system-running',
    'list-units',
    'list-unit-files',
    'list-timers',
    'list-sockets',
    'list-dependencies',
    'list-jobs',
    'list-machines',
    'list-paths',
    'list-automounts',
    'show',
    'cat',
    'get-default',
    'show-environment',
  ],
  loginctl: [
    'list-sessions',
    'list-users',
    'list-seats',
    'session-status',
    'show-session',
    'user-status',
    'show-user',
    'seat-status',
    'show-seat',
  ],
  timedatectl: ['status', 'show', 'list-timezones', 'timesync-status', 'show-timesync'],
  hostnamectl: ['status', 'show'],
  localectl: ['status', 'list-locales', 'list-keymaps', 'list-x11-keymap-layouts'],
  'rpm-ostree': ['status'],
  flatpak: ['list', 'info', 'remote-ls', 'remotes', 'history', 'search', 'ps', 'documents', 'permission-show'],
  wpctl: ['status', 'get-volume', 'inspect'],
  pactl: [
    'list',
    'info',
    'stat',
    'get-default-sink',
    'get-default-source',
    'get-sink-volume',
    'get-sink-mute',
    'get-source-volume',
    'get-source-mute',
  ],
  powerprofilesctl: ['get', 'list', 'version'],
  bluetoothctl: ['show', 'devices', 'info', 'list', 'paired-devices', 'version'],
  gsettings: ['get', 'list-schemas', 'list-keys', 'list-children', 'list-recursively', 'range', 'describe', 'writable'],
  resolvectl: ['status', 'query', 'statistics', 'dns', 'domain'],
  coredumpctl: ['list', 'info'],
  'systemd-analyze': ['time', 'blame', 'critical-chain'],
  // not windows nor focused-window: their titles belong to the windows category of Settings › Approvals
  niri: ['outputs', 'workspaces', 'focused-output', 'layers', 'keyboard-layouts', 'version', 'overview-state'],
};

// The command's kind for Always allow
function keyOf(name: string, a: string[]): string {
  if (!MULTI.has(name)) return name;
  if (name === 'niri') {
    const ops = operands(a);
    return ops[0] === 'msg' && ops[1] ? `niri ${ops[1]}` : `niri ${ops[0] ?? ''}`.trim();
  }
  if (name === 'dms') {
    const ops = operands(a);
    return ops[0] === 'ipc' && ops[1] === 'call' && ops[2] ? `dms ${ops[2]}` : `dms ${ops[0] ?? ''}`.trim();
  }
  let sub = operands(a, VALUED[name] ?? [])[0];
  if (name === 'nmcli')
    sub =
      expand(sub, ['general', 'networking', 'radio', 'connection', 'device', 'agent', 'monitor']) ?? sub ?? undefined;
  if (name === 'ip')
    sub = expand(sub, ['address', 'route', 'link', 'neighbour', 'rule', 'maddress', 'netns', 'monitor']) ?? sub;
  return sub ? `${name} ${sub}` : name;
}

// The subcommand rule: none (the default view) or a read-only one is safe; else a card
// A reminder of BMO's own stopped (systemd-run --user --unit=bmo-timer-…, made on a card, once it moved into a
// timer plugin): as harmless as stopping a timer. Named units only, no pattern
function bmoReminder(a: string[]): boolean {
  const [sub, ...units] = operands(a, VALUED.systemctl);
  return (
    a.includes('--user') &&
    !longHas(a, ['system', 'global']) &&
    sub === 'stop' &&
    units.length > 0 &&
    units.every((u) => /^bmo-timer-[\w-]+\.(?:timer|service)$/.test(u))
  );
}

function bySub(name: string, a: string[], extra: string[] = []): R {
  const sub = operands(a, VALUED[name] ?? [])[0];
  if (!sub || SUBS[name].includes(sub) || extra.includes(sub)) return safe();
  return ask(`${name} ${sub} may change something`);
}

const CHECKS: Record<string, (a: string[]) => R> = {
  date: (a) => (shortHas(a, 's') || longHas(a, ['set']) ? strict('date --set changes the clock') : safe()),
  hostname: (a) =>
    operands(a).length || shortHas(a, 'Fb') || longHas(a, ['file', 'boot'])
      ? ask('hostname with a name changes it')
      : safe(),
  sort: (a) =>
    shortHas(a, 'o') || longHas(a, ['output', 'compress-program'])
      ? strict('sort -o writes a file')
      : longHas(a, ['files0-from'])
        ? strict('sort --files0-from reads the files it is fed')
        : safe(),
  // diff -r reads whole folders, and diff -N of two folders their top-level files
  diff: (a) => ({ v: SAFE, recurse: operands(a) }),
  // BSD e (ps e, ps aux e) prints every process's environment; a value of -C, -u, -o… is not an option word
  ps: (a) =>
    a.some(
      (x, i) =>
        /^[a-zA-Z]*e[a-zA-Z]*$/.test(x) &&
        !(i > 0 && (/^-[a-zA-Z]*[CGgoOpqstUu]$/.test(a[i - 1]) || /^--[a-zA-Z]+$/.test(a[i - 1]))),
    )
      ? strict('ps e shows the environments of the processes')
      : safe(),
  uniq: (a) => (operands(a, ['-f', '-s', '-w']).length > 1 ? strict('uniq writes its second file') : safe()),
  file: (a) => (shortHas(a, 'C') || longHas(a, ['compile']) ? strict('file -C writes a file') : safe()),
  tree: (a) => (shortHas(a, 'oR') || longHas(a, ['output']) ? strict('tree -o writes a file') : safe()),
  top: (a) => (shortHas(a, 'b') && shortHas(a, 'n') ? safe() : ask('top without -b -n runs forever')),
  sensors: (a) => (shortHas(a, 's') || longHas(a, ['set']) ? strict('sensors -s writes settings') : safe()),
  grep: (a) => {
    const dRecurse = a.some((x, i) => /^-[^-]*drecurse$/.test(x) || (/^-[^-]*d$/.test(x) && a[i + 1] === 'recurse'));
    if (!shortHas(a, 'rR') && !dRecurse && !longHas(a, ['recursive', 'dereference-recursive', 'directories']))
      return safe();
    const ops = operands(a, ['-e', '-f', '-m', '-A', '-B', '-C', '-d', '-D']);
    return {
      v: ASK,
      why: 'grep -r reads a whole folder, hidden files too',
      recurse: ops.length > 1 ? ops : [...ops, '.'],
    };
  },
  rg: (a) => {
    if (longHas(a, ['pre', 'pre-glob', 'search-zip']) || shortHas(a, 'z'))
      return strict('rg --pre and -z run other programs');
    if (shortHas(a, 'u.L') || longHas(a, ['hidden', 'no-ignore', 'unrestricted', 'follow']))
      return ask('rg would read hidden files');
    const ops = operands(a, ['-e', '-f', '-g', '-t', '-T', '-m', '-A', '-B', '-C', '-j', '-M', '-E', '--type']);
    return { v: SAFE, recurse: ops.length > 1 ? ops : [...ops, '.'] };
  },
  find: (a) => {
    if (hasWord(a, ['-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint', '-fprint0', '-fprintf', '-fls']))
      return strict('find -delete, -exec and -fprint change things or run commands');
    const notPaths = new Set<number>();
    const pattern = ['-name', '-iname', '-path', '-ipath', '-regex', '-iregex', '-wholename', '-iwholename', '-lname'];
    a.forEach((x, i) => {
      if (pattern.includes(x)) notPaths.add(i + 2);
    });
    return { v: SAFE, notPaths };
  },
  journalctl: (a) =>
    longHas(a, [
      'vacuum-size',
      'vacuum-time',
      'vacuum-files',
      'rotate',
      'flush',
      'sync',
      'relinquish-var',
      'smart-relinquish-var',
      'setup-keys',
      'update-catalog',
      'cursor-file',
    ])
      ? strict('journalctl maintenance options change the journal')
      : safe(),
  dmesg: (a) =>
    shortHas(a, 'cCDEn') || longHas(a, ['clear', 'read-clear', 'console-off', 'console-on', 'console-level'])
      ? strict('dmesg can clear the log or change the console')
      : safe(),
  ss: (a) => (shortHas(a, 'KD') || longHas(a, ['kill', 'diag']) ? strict('ss -K kills sockets') : safe()),
  getent: (a) => (hasWord(a, ['shadow', 'gshadow']) ? strict('getent shadow reads passwords') : safe()),
  command: (a) => (shortHas(a, 'vV') ? safe() : strict('command runs another command')),
  'nvidia-smi': (a) => {
    const ok = ['-L', '--list-gpus', '-q', '--query', '-x', '--xml-format', '-d', '--display', '-i', '--id', '-u'];
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (['-d', '--display', '-i', '--id', '-l', '-lms', '--loop', '--loop-ms'].includes(x)) {
        i++;
        continue;
      }
      if (ok.includes(x) || /^--(query-gpu|query-compute-apps|format|id|display|loop|loop-ms)=/.test(x)) continue;
      return strict('nvidia-smi can change the card settings');
    }
    return safe();
  },
  systemctl: (a) =>
    shortHas(a, 'HM') || longHas(a, ['host', 'machine'])
      ? ask('a remote systemctl')
      : bmoReminder(a)
        ? safe()
        : bySub('systemctl', a),
  loginctl: (a) => bySub('loginctl', a),
  timedatectl: (a) => bySub('timedatectl', a),
  hostnamectl: (a) => bySub('hostnamectl', a),
  localectl: (a) => bySub('localectl', a),
  'rpm-ostree': (a) => bySub('rpm-ostree', a),
  flatpak: (a) => bySub('flatpak', a),
  wpctl: (a) => bySub('wpctl', a),
  pactl: (a) => bySub('pactl', a),
  powerprofilesctl: (a) => bySub('powerprofilesctl', a),
  gsettings: (a) => bySub('gsettings', a),
  resolvectl: (a) =>
    operands(a).length > 1 && operands(a)[0] !== 'query'
      ? ask('resolvectl with values changes DNS')
      : bySub('resolvectl', a),
  coredumpctl: (a) => bySub('coredumpctl', a),
  'systemd-analyze': (a) => bySub('systemd-analyze', a),
  bluetoothctl: (a) => (operands(a).length ? bySub('bluetoothctl', a) : ask('bluetoothctl alone is interactive')),
  upower: (a) => (longHas(a, ['monitor', 'monitor-detail']) ? ask('upower --monitor runs forever') : safe()),
  brightnessctl: (a) => {
    const sub = operands(a, VALUED.brightnessctl)[0];
    return !sub || ['g', 'get', 'i', 'info', 'm', 'max'].includes(sub) ? safe() : ask('brightnessctl set changes it');
  },
  playerctl: (a) => {
    const ops = operands(a, VALUED.playerctl);
    const [sub, ...rest] = ops;
    if (!sub || ['status', 'metadata'].includes(sub)) return safe();
    if (['position', 'volume', 'loop', 'shuffle'].includes(sub) && !rest.length) return safe();
    return ask(`playerctl ${sub} controls the player`);
  },
  ip: (a) => {
    if (hasWord(a, ['-b', '-batch', '-force', '-n', '-netns', '-rc', '-rcvbuf']))
      return strict('ip -batch runs commands');
    const [obj, verb] = operands(a, VALUED.ip);
    const o = expand(obj, ['address', 'route', 'link', 'neighbour', 'neighbor', 'rule', 'maddress', 'netns']);
    if (!obj) return safe();
    if (o === 'netns' && verb === 'exec') return strict('ip netns exec runs a command');
    if (!o || o === 'netns') return ask(`ip ${obj} may change the network`);
    if (!verb || ['show', 'list', 'ls', 'lst', 's', 'sh', 'sho', 'l'].includes(verb)) return safe();
    if (o === 'route' && ['get', 'g'].includes(verb)) return safe();
    return ask(`ip ${o} ${verb} changes the network`);
  },
  nmcli: (a) => {
    if (shortHas(a, 's') || longHas(a, ['show-secrets'])) return strict('nmcli -s shows the passwords');
    const ops = operands(a, VALUED.nmcli);
    const obj = expand(ops[0], ['general', 'networking', 'radio', 'connection', 'device', 'agent', 'monitor']);
    const rest = ops.slice(1);
    if (!ops[0]) return safe();
    if (!obj) return ask(`nmcli ${ops[0]}`);
    const sub = rest[0];
    switch (obj) {
      case 'general':
        return !sub || expand(sub, ['status', 'permissions']) || (['hostname', 'logging'].includes(sub) && !rest[1])
          ? safe()
          : ask('nmcli general changes settings');
      case 'networking':
        return !sub || (expand(sub, ['connectivity']) && (!rest[1] || rest[1] === 'check'))
          ? safe()
          : ask('nmcli networking on/off changes the network');
      case 'radio':
        return rest.length === 0 || (rest.length === 1 && ['all', 'wifi', 'wwan'].includes(rest[0]))
          ? safe()
          : ask('nmcli radio switches a radio');
      case 'connection':
        return !sub || expand(sub, ['show']) === 'show' ? safe() : ask('nmcli connection changes a connection');
      case 'device': {
        if (rest.includes('show-password')) return strict('it shows the Wi-Fi password');
        if (!sub || ['status', 'show'].includes(expand(sub, ['status', 'show']) ?? '')) return safe();
        if (['wifi', 'lldp'].includes(sub) && (!rest[1] || rest[1] === 'list')) return safe();
        return ask('nmcli device changes a device');
      }
      default:
        return ask(`nmcli ${obj}`);
    }
  },
  rpm: (a) => {
    if (
      longHas(a, ['eval', 'define', 'undefine', 'macros', 'rcfile', 'pipe', 'load']) ||
      a.some((x) => /^-[DE]/.test(x))
    )
      return strict('rpm --eval and --define can run code');
    const mode = a.find((x) => x.startsWith('-'));
    if (mode && (/^-[qV][a-zA-Z]*$/.test(mode) || ['--query', '--verify', '--version', '--querytags'].includes(mode)))
      return safe();
    return ask('rpm may install or remove packages');
  },
  dnf: (a) => {
    if (longHas(a, ['setopt', 'config', 'pluginpath', 'pluginconfpath', 'enableplugin']) || shortHas(a, 'c'))
      return strict('dnf options that load other code');
    const [sub, sub2] = operands(a, VALUED.dnf);
    const read = [
      'list',
      'info',
      'repoquery',
      'rq',
      'check-update',
      'check-upgrade',
      'search',
      'se',
      'repolist',
      'repoinfo',
      'provides',
      'wp',
      'whatprovides',
      'deplist',
      'leaves',
    ];
    if (!sub || read.includes(sub)) return safe();
    if (sub === 'history' && (!sub2 || ['list', 'info'].includes(sub2))) return safe();
    if (['updateinfo', 'advisory'].includes(sub) && (!sub2 || ['list', 'info', 'summary'].includes(sub2)))
      return safe();
    if (sub === 'repo' && ['list', 'info'].includes(sub2 ?? '')) return safe();
    return ask(`dnf ${sub} changes packages`);
  },
  git: (a) => {
    if (a.some((x) => ['-c', '--config-env'].includes(x) || /^--(exec-path|config-env)=/.test(x)))
      return strict('git -c can run commands');
    if (longHas(a, ['output', 'ext-diff', 'textconv'])) return strict('git --output writes a file');
    if (longHas(a, ['open-files-in-pager']) || a.some((x) => /^-O/.test(x)))
      return strict('git grep -O runs a program');
    if (a.includes('--no-index')) return strict('git --no-index reads files outside a repository');
    const ops = operands(a, VALUED.git);
    const [sub, sub2] = ops;
    const read = [
      'status',
      'log',
      'diff',
      'show',
      'rev-parse',
      'ls-files',
      'ls-tree',
      'blame',
      'describe',
      'shortlog',
      'cat-file',
      'grep',
      'whatchanged',
      'count-objects',
      'version',
      'show-ref',
      'merge-base',
      'rev-list',
      'name-rev',
    ];
    if (!sub || read.includes(sub)) return safe();
    const after = a.slice(a.indexOf(sub) + 1);
    const listOnly = (flags: string[]) => !operands(after).length || hasWord(after, flags);
    if (
      sub === 'branch' &&
      (listOnly(['--list', '-l']) || hasWord(after, ['--show-current'])) &&
      !shortHas(after, 'dDmMcC')
    )
      return safe();
    if (sub === 'tag' && listOnly(['--list', '-l']) && !shortHas(after, 'dsafu')) return safe();
    if (sub === 'remote' && (!sub2 || ['show', 'get-url'].includes(sub2))) return safe();
    if (['stash', 'worktree', 'submodule', 'reflog'].includes(sub) && ['list', 'show', 'status'].includes(sub2 ?? ''))
      return safe();
    if (sub === 'reflog' && !sub2) return safe();
    if (sub === 'config' && hasWord(after, ['--get', '--get-all', '--get-regexp', '--list', '-l'])) return safe();
    return ask(`git ${sub} may change the repository`);
  },
  niri: (a) => {
    const ops = operands(a);
    if (ops[0] !== 'msg') return ask(`niri ${ops[0] ?? ''}`);
    const sub = ops[1];
    if (sub === 'action' && /^spawn/.test(ops[2] ?? '')) return strict('niri spawn runs a command');
    if (sub && SUBS.niri.includes(sub)) return safe();
    return ask(`niri msg ${sub ?? ''} acts on the desktop`);
  },
  dms: (a) => {
    const ops = operands(a);
    if (ops[0] === 'ipc' && (!ops[1] || ['show', 'list'].includes(ops[1]))) return safe();
    if (ops[0] === 'ipc' && ops[1] === 'call' && ops.length === 4 && /^(get|list|status|is[A-Z])/.test(ops[3]))
      return safe();
    if (!ops.length && longHas(a, ['version'])) return safe();
    return ask('dms may change the shell');
  },
};
CHECKS.egrep = CHECKS.grep;
CHECKS.fgrep = CHECKS.grep;
CHECKS.dnf5 = CHECKS.dnf;
CHECKS.yum = CHECKS.dnf;

// Where a program given by its path may live and still be the system's own
const SYSTEM_BIN = ['/usr/bin/', '/bin/', '/usr/sbin/', '/sbin/'];

export function checkCommand(argv: string[]): Check {
  let name = argv[0];
  if (name.includes('/')) {
    const dir = SYSTEM_BIN.find((d) => name.startsWith(d) && !name.slice(d.length).includes('/'));
    name = dir ? name.slice(dir.length) : '';
  }
  const a = argv.slice(1);
  if (!name || !/^[A-Za-z0-9._+-]+$/.test(name)) return { v: STRICT, key: '', why: 'a program by its path' };
  const lower = name.toLowerCase();
  const key = keyOf(lower, a).toLowerCase();
  const offer = ruleOk(key) ? key : '';
  if (NEVER_ALWAYS.has(lower) || /^mkfs/.test(lower))
    return { v: STRICT, key: '', why: `${name} can run or destroy anything` };
  const check = CHECKS[lower];
  const r: R = check ? check(a) : READERS.has(lower) ? safe() : ask(`${name} is not a known read-only program`);
  return {
    v: r.v,
    key: r.v === STRICT ? '' : offer,
    why: r.why ?? '',
    ...(r.recurse ? { recurse: r.recurse } : {}),
    ...(r.notPaths ? { notPaths: r.notPaths } : {}),
  };
}
