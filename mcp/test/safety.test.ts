// The gate's security core: which command lines and files run without a card, at each trust level, against a fake
// home with private places, links into them and globs that reach them. Then the secret masker.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { defaultTrust, type Trust } from '../../shared/trust.ts';
import { decideRead, decideShell, decideWrite } from '../src/safety/gate.ts';
import { maskSecrets } from '../src/safety/mask.ts';
import { parseShell } from '../src/safety/shell-parse.ts';

const home = mkdtempSync(join(tmpdir(), 'bmo-home-'));
for (const d of ['.ssh', '.gnupg', '.config/heybmo', '.config/niri', '.config/google-chrome', 'Projects/app', 'docs'])
  mkdirSync(join(home, d), { recursive: true });
for (const [f, t] of [
  ['.ssh/id_ed25519', 'PRIVATE'],
  ['.config/heybmo/keys.json', '{}'],
  ['.config/niri/config.kdl', 'x'],
  ['Projects/app/.env', 'KEY=1'],
  ['Projects/app/main.ts', 'x'],
  ['docs/notes.txt', 'x'],
  ['docs/server.pem', 'x'],
])
  writeFileSync(join(home, f), t);
symlinkSync(join(home, '.ssh'), join(home, 'docs/innocent'));
symlinkSync(join(home, '.ssh/id_ed25519'), join(home, 'docs/readme.txt'));

const trust = (o: Partial<Trust> = {}): Trust => ({ ...defaultTrust(), ...o });
const shell = (cmd: string, t = trust(), extra: { admin?: boolean; cwd?: string } = {}) =>
  decideShell(cmd, { cwd: extra.cwd ?? home, home, trust: t, admin: extra.admin });

// Read-only automatic (the default): these run at once
const AUTO = [
  'date',
  "date '+%H:%M'",
  'date +%A\\ %d',
  'date -u +"%Y-%m-%d %H:%M"',
  'uptime',
  'whoami',
  'hostname',
  'hostname -I',
  'uname -a',
  'id',
  'df -h',
  'du -sh ~/docs',
  'free -m',
  'lsblk -f',
  'lscpu',
  'lspci -k',
  'lsusb',
  'ps aux',
  'ps -C firefox -o pid=',
  'diff ~/docs/notes.txt ~/Projects/app/main.ts',
  'ps -eo pid,pcpu,comm --sort=-pcpu',
  'pgrep -a firefox',
  'top -b -n1',
  'top -b -n 1 -o %MEM',
  'sensors',
  'ls -la',
  'ls ~/docs',
  'ls ~/docs/n*.txt',
  'stat ~/docs/notes.txt',
  'file ~/docs/notes.txt',
  'wc -l ~/docs/notes.txt',
  'head -n 20 ~/docs/notes.txt',
  'tail -f ~/docs/notes.txt',
  'cat ~/docs/notes.txt',
  'cat /etc/os-release',
  'cat ~/.config/niri/config.kdl',
  'grep -i error ~/docs/notes.txt',
  'rg TODO ~/Projects',
  'find ~/docs -name "*.txt"',
  'find ~ -name "*.pem" -type f',
  'which firefox',
  'type ls',
  'echo hello',
  "printf '%s\\n' a b",
  'journalctl -b -p err --no-pager',
  'journalctl --user -u pipewire -n 50',
  'systemctl status bluetooth',
  'systemctl --user is-active pipewire',
  'systemctl list-units --failed',
  'systemctl --failed',
  'systemctl --user stop bmo-timer-mxm3kxnb.timer',
  'ip addr',
  'ip -br a',
  'ip route show',
  'ip route get 1.1.1.1',
  'ip link show dev eth0',
  'nmcli',
  'nmcli -t -f NAME,TYPE connection show',
  'nmcli device status',
  'nmcli dev wifi list',
  'nmcli radio',
  'nmcli radio wifi',
  'nmcli general status',
  'playerctl status',
  'playerctl metadata',
  'playerctl -p spotify metadata --format "{{title}}"',
  'flatpak list',
  'flatpak remote-ls --updates',
  'rpm -q kernel',
  'rpm -qa',
  'rpm -qi bash',
  'dnf list --installed',
  'dnf5 check-update',
  'dnf info firefox',
  'dnf repoquery --whatrequires bash',
  'dnf history list',
  'niri msg workspaces',
  'niri msg -j outputs',
  'dms ipc call audio getVolume',
  'wpctl status',
  'wpctl get-volume @DEFAULT_AUDIO_SINK@',
  'pactl list sinks short',
  'pactl get-default-sink',
  'git status',
  'git log --oneline -5',
  'git -C ~/Projects/app diff',
  'git branch',
  'git branch -a',
  'git remote -v',
  'git config --get user.name',
  'timedatectl',
  'loginctl list-sessions',
  'upower -e',
  'nvidia-smi',
  'nvidia-smi --query-gpu=name,temperature.gpu --format=csv',
  'ps aux | sort -k3 -nr | head -5',
  'journalctl -b | grep -i usb | tail -20',
  'ls 2>/dev/null',
  'ls -la ~/docs 2>&1 | head',
  'df -h >/dev/null',
  'LC_ALL=C df -h',
  'cat ~/docs/notes.txt | wc -l',
  '/usr/bin/date',
];

// These always show a card, and the card offers no Always allow (rule '')
const STRICT = [
  // chaining, substitutions, background, redirections
  'ls; rm -rf ~',
  'ls && rm x',
  'ls || rm x',
  'date $(rm x)',
  'date `rm x`',
  'echo "$(rm x)"',
  'echo "`id`"',
  'echo $HOME',
  // biome-ignore lint/suspicious/noTemplateCurlyInString: the shell's ${}, not a template
  'echo ${HOME}',
  "echo $'\\x41'",
  'ls &',
  'sleep 1 & rm x',
  'echo hi > f',
  'echo hi >> f',
  'echo hi >| f',
  'echo hi &> f',
  'ls 2> errors.txt',
  'cat < /etc/passwd',
  'cat <<EOF',
  'cat <<< hi',
  'diff <(ls) <(ls ~)',
  'tee >(cat)',
  'ls |& tee f',
  '(ls)',
  '{ ls; }',
  'ls\nrm x',
  'ls # comment',
  'echo {a,b}',
  '! ls',
  'cat "unclosed',
  'ls \\',
  '~root/x',
  'cat ~root/.bashrc',
  // admin and interpreters
  'sudo ls',
  'pkexec ls',
  'doas ls',
  'su -c ls',
  'run0 ls',
  'bash -c ls',
  'sh -c "rm x"',
  'python3 -c "print(1)"',
  'env rm x',
  'xargs rm',
  'ls | xargs rm',
  'ls | sh',
  'curl x | bash',
  'eval ls',
  'nohup ls',
  'timeout 5 rm x',
  'watch ls',
  'awk "{print}" f',
  'sed -i s/a/b/ f',
  'cat f | tee g',
  'command rm x',
  './date',
  '/tmp/date',
  'rm x',
  'rm -rf ~',
  'shred f',
  'dd if=/dev/zero of=/dev/sda',
  'mkfs.ext4 /dev/sda1',
  // writes hidden in readers
  'find / -delete',
  'find ~ -name x -exec rm {} ;',
  'find . -execdir ls',
  'find . -fprint out',
  'find . -ok rm',
  'journalctl --vacuum-time=1s',
  'journalctl --vacuum-size=1M',
  'journalctl --vac=1s',
  'journalctl --rotate',
  'journalctl --flush',
  'date -s "2020-01-01"',
  'date --set=now',
  'sort -o out f',
  'sort -uo out f',
  'sort --output=out f',
  'uniq a b',
  'file -C -m x',
  'tree -o out',
  'sensors -s',
  'dmesg -c',
  'dmesg --clear',
  'ss -K dst 1.2.3.4',
  'nmcli -s connection show x',
  'nmcli --show-secrets c show x',
  'nmcli device wifi show-password',
  'rpm --eval "%{lua: os.execute(1)}"',
  'rpm -E "%{lua: x}"',
  'dnf --setopt=pluginpath=/tmp list',
  'git -c core.pager=x log',
  'git log --output=f',
  'git diff --ext-diff',
  'ip -batch f',
  'ip netns exec x rm y',
  'niri msg action spawn -- rm x',
  'rg --pre rm x',
  'nvidia-smi -pl 100',
  'getent shadow',
  'X=1 ls',
  'PATH=/tmp ls',
  'LD_PRELOAD=x.so ls',
  'BASH_ENV=x ls',
  'PAGER=sh git log',
  // private places, as written, by glob, by link, by name
  'cat ~/.ssh/*',
  'cat ~/.ssh/id_ed25519',
  'ls ~/.ssh',
  'ls ~/.s*',
  'cat ~/.s*/*',
  'head ~/.ss?/id_*',
  'cat ~/.bash[[:punct:]]history',
  'cat ~/.[[:alpha:]]sh/config',
  'cat ~/.bash_histor[]y]',
  'cat ~/.ss[!]x]/*',
  'cat ~/docs/innocent/id_ed25519',
  'ls ~/docs/innocent',
  'cat ~/docs/readme.txt',
  'cat ~/docs/*',
  'cat ~/.config/*/keys.json',
  'cat ~/.config/heybmo/keys.json',
  'cat .env',
  'cat ~/Projects/app/.env',
  'grep KEY Projects/app/.env',
  'cat ~/docs/server.pem',
  'cat x.key',
  'cat ~/.netrc',
  'cat ~/.aws/credentials',
  'ls ~/.kube',
  'cat ~/.bash_history',
  'cat ~/.local/share/keyrings/login.keyring',
  'ls ~/.mozilla/firefox',
  'ls ~/.config/google-chrome',
  'ls ~/.var/app/org.mozilla.firefox',
  'cat ~/.var/app/org.signal.Signal/config/Signal/config.json',
  'cat ~/.var/app/im.riot.Riot/config/Element/Local\\ Storage/leveldb/000003.log',
  'ls ~/.var/app/org.keepassxc.KeePassXC',
  'cat ~/.local/share/TelegramDesktop/tdata/key_datas',
  'head /etc/shadow',
  'cat /etc/gshadow',
  'ls /etc/sudoers.d',
  // the clipboard's and notifications' history: their own categories, never a plain read
  'cat ~/.cache/dms/notification_history.json',
  'ls ~/.cache/dms/clipboard',
  'rg -i password ~/.cache/dms',
  'grep -r token ~/.cache',
  'cat /etc/ssh/ssh_host_ed25519_key',
  'cat /proc/self/environ',
  'cat /proc/1/environ',
  'ls /root',
  'grep -r password /etc/NetworkManager/system-connections',
  'rg foo ~',
  'rg foo /',
  'rg foo ~/.config',
  'grep -e x --file=/home/u/.ssh/config y',
  'git -C ~/.password-store log',
  // readers that reach the whole home in other ways
  'diff -rN /srv ~',
  'diff -N /srv ~',
  'git diff --no-index /srv ~',
  'git grep --no-index -i pass',
  'grep -d recurse -i pass ~',
  'grep -drecurse -i pass ~',
  "find ~ -name '*_history' -print0 | sort --files0-from=-",
  "git grep -O'touch /tmp/pwned;' -e hello",
  'git grep --open-files-in-pager=x -e hello',
  'ps eww -u someone',
  'ps aux e',
];

// These show a card that may offer Always allow for their kind
const ASK: [string, string][] = [
  ['systemctl stop x', 'systemctl stop'],
  // only BMO's own reminders, by name, of the user
  ['systemctl stop bmo-timer-mxm3kxnb.timer', 'systemctl stop'],
  ['systemctl --user stop bmo-timer-mxm3kxnb.timer dms.service', 'systemctl stop'],
  ["systemctl --user stop 'bmo-timer-*'", 'systemctl stop'],
  ['systemctl --user restart bmo-timer-mxm3kxnb.timer', 'systemctl restart'],
  ['systemctl restart bluetooth', 'systemctl restart'],
  ['systemctl --user enable foo', 'systemctl enable'],
  ['nmcli radio wifi off', 'nmcli radio'],
  ['nmcli c up home', 'nmcli connection'],
  ['nmcli device disconnect wlan0', 'nmcli device'],
  ['nmcli networking off', 'nmcli networking'],
  ['dnf install vim', 'dnf install'],
  ['dnf5 upgrade', 'dnf5 upgrade'],
  ['flatpak update -y', 'flatpak update'],
  ['git commit -m x', 'git commit'],
  ['git push', 'git push'],
  ['git branch new-one', 'git branch'],
  ['playerctl play-pause', 'playerctl play-pause'],
  ['playerctl volume 0.5', 'playerctl volume'],
  ['wpctl set-volume @DEFAULT_AUDIO_SINK@ 50%', 'wpctl set-volume'],
  ['pactl set-sink-mute 0 1', 'pactl set-sink-mute'],
  ['ip link set eth0 down', 'ip link'],
  ['niri msg action focus-workspace 2', 'niri action'],
  // window titles belong to the windows category: a card here
  ['niri msg windows', 'niri windows'],
  ['niri msg -j focused-window', 'niri focused-window'],
  ['dms ipc call audio setVolume 50', 'dms audio'],
  ['less /etc/os-release', 'less'],
  ['kill 1234', 'kill'],
  ['pkill firefox', 'pkill'],
  ['curl https://example.com', 'curl'],
  ['top', 'top'],
  ['grep -r TODO ~/Projects', 'grep'],
  ['rg --hidden TODO ~/Projects', 'rg'],
  ['hostname newname', 'hostname'],
  ['brightnessctl set 50%', 'brightnessctl set'],
  ['mv a b', 'mv'],
  ['cp a b', 'cp'],
  ['chmod +x f', 'chmod'],
  ['touch f', 'touch'],
  ['mkdir x', 'mkdir'],
  ['rpm -e foo', 'rpm'],
  ['bluetoothctl', 'bluetoothctl'],
  ['ps aux | less', 'less'],
];

test('read-only automatic: read-only command lines run at once', () => {
  for (const c of AUTO) assert.equal(shell(c).auto, true, `should run at once: ${c} (${shell(c).why})`);
});

test('read-only automatic: refused lines ask, with no Always allow', () => {
  for (const c of STRICT) {
    const d = shell(c);
    assert.equal(d.auto, false, `should ask: ${c}`);
    assert.equal(d.rule, '', `no Always allow for: ${c} (offered ${d.rule})`);
  }
  // a versioned interpreter is the interpreter
  assert.match(shell('python3.15 -c x').why, /python3\.15 can run or destroy anything/);
});

test('read-only automatic: changes ask and offer their kind', () => {
  for (const [c, rule] of ASK) {
    const d = shell(c);
    assert.equal(d.auto, false, `should ask: ${c}`);
    assert.equal(d.rule, rule, `kind of: ${c}`);
  }
});

test('always allowed kinds run at once, but never into private places nor with refused forms', () => {
  const t = trust({ allow: ['systemctl restart', 'journalctl', 'grep', 'less', 'mv', 'find'] });
  assert.equal(shell('systemctl restart bluetooth', t).auto, true);
  assert.equal(shell('systemctl stop bluetooth', t).auto, false);
  assert.equal(shell('less /etc/os-release', t).auto, true);
  assert.equal(shell('journalctl -b | less', t).auto, true);
  assert.equal(shell('grep -r TODO ~/Projects', t).auto, true);
  assert.equal(shell('mv ~/docs/notes.txt ~/docs/n.txt', t).auto, true);
  // the allowed kind never covers what is refused or private
  assert.equal(shell('less ~/.ssh/id_ed25519', t).auto, false);
  assert.equal(shell('grep -r x ~', t).auto, false);
  assert.equal(shell('grep -r -e x ~', t).auto, false);
  assert.equal(shell('mv ~/.ssh/id_ed25519 /tmp', t).auto, false);
  assert.equal(shell('journalctl --vacuum-time=1s', t).auto, false);
  assert.equal(shell('find / -delete', t).auto, false);
  assert.equal(shell('less x; rm y', t).auto, false);
  assert.equal(shell('less $(rm y)', t).auto, false);
  // two different kinds in a pipe: no single kind to offer
  assert.deepEqual(shell('kill 1 | curl x'), { auto: false, rule: '', why: shell('kill 1 | curl x').why });
});

test('always ask: everything asks, nothing to always allow', () => {
  const t = trust({ level: 'ask', allow: ['git commit'] });
  for (const c of ['date', 'ls', 'git status', 'git commit -m x']) assert.deepEqual(shell(c, t).auto, false, c);
  assert.equal(shell('systemctl stop x', t).rule, '');
  assert.equal(decideRead(join(home, 'docs/notes.txt'), { home, trust: t }).auto, false);
});

test('everything but admin: runs all but admin, private places and wiping home', () => {
  const t = trust({ level: 'all' });
  for (const c of ['systemctl stop x', 'rm ~/docs/notes.txt', 'ls; touch /tmp/x', 'echo hi > /tmp/f', 'git push'])
    assert.equal(shell(c, t).auto, true, c);
  for (const c of [
    'sudo ls',
    'ls | sudo tee f',
    'ls; sudo rm x',
    'echo $(pkexec ls)',
    'cat ~/.ssh/id_ed25519',
    'ls; cat ~/.ssh/id_ed25519',
    'rm -rf ~',
    'rm -rf /',
    'rm -rf ~/.config',
    'ls; rm -rf ~',
    'cat /etc/shadow',
    'echo x > ~/.config/heybmo/approvals.json',
    'echo x > $HOME/.config/heybmo/approvals.json',
    'cat ~/.config/gh/hosts.yml; true',
    'cd /tmp; mv ~ /tmp/x',
    'true; find ~ -delete',
    'true; chmod -R 000 ~',
  ])
    assert.equal(shell(c, t).auto, false, c);
  assert.equal(shell('ls', t, { admin: true }).auto, false);
});

test('admin always asks, whatever the level or the list', () => {
  for (const level of ['ask', 'readonly', 'all'] as const)
    assert.equal(shell('date', trust({ level, allow: ['date'] }), { admin: true }).auto, false);
});

test('a private working folder asks even for date', () => {
  assert.equal(shell('date', trust(), { cwd: join(home, '.ssh') }).auto, false);
  assert.equal(shell('ls', trust(), { cwd: join(home, 'docs/innocent') }).auto, false);
});

test('files: ordinary reads run at once, private ones ask, writes ask but at the last level', () => {
  const o = { home, trust: trust() };
  assert.equal(decideRead(join(home, 'docs/notes.txt'), o).auto, true);
  for (const f of [
    '.ssh/id_ed25519',
    'docs/readme.txt',
    'docs/innocent/id_ed25519',
    'Projects/app/.env',
    'docs/server.pem',
    '.config/heybmo/keys.json',
    '.cache/dms/notification_history.json',
    '.cache/dms/clipboard/1796233019371224006.png',
    '.cache/cliphist/db',
    '.claude/.credentials.json',
  ])
    assert.equal(decideRead(join(home, f), o).auto, false, f);
  assert.equal(decideRead(join(home, '.cache/dms/cache.json'), o).auto, true);
  assert.equal(decideRead('/etc/shadow', o).auto, false);
  assert.equal(decideRead('/proc/self/task/1234/environ', o).auto, false);
  assert.equal(decideWrite(join(home, 'docs/new.txt'), o).auto, false);
  assert.equal(decideWrite(join(home, 'docs/new.txt'), { home, trust: trust({ level: 'all' }) }).auto, true);
  assert.equal(decideWrite(join(home, '.ssh/authorized_keys'), { home, trust: trust({ level: 'all' }) }).auto, false);
  assert.equal(
    decideWrite(join(home, '.config/heybmo/approvals.json'), { home, trust: trust({ level: 'all' }) }).auto,
    false,
  );
});

test('the parser reads quotes, escapes, ~ and globs like bash', () => {
  const p = (s: string) => {
    const r = parseShell(s, home, home);
    return r.ok ? r.commands.map((c) => c.argv) : r.why;
  };
  assert.deepEqual(p(`echo 'a b' "c d" e\\ f`), [['echo', 'a b', 'c d', 'e f']]);
  assert.deepEqual(p(`echo "a\\"b" 'x"y'`), [['echo', 'a"b', 'x"y']]);
  assert.deepEqual(p('ls ~ ~/docs'), [['ls', home, join(home, 'docs')]]);
  assert.deepEqual(p("ls '~'"), [['ls', '~']]);
  assert.deepEqual(p('ls ~/docs/*.txt'), [['ls', join(home, 'docs/notes.txt'), join(home, 'docs/readme.txt')]]);
  assert.deepEqual(p("ls '~/docs/*.txt'"), [['ls', '~/docs/*.txt']]);
  assert.deepEqual(p('ls ~/docs/*.none'), [['ls', join(home, 'docs/*.none')]]);
  // hidden names only for a part that starts with a dot
  assert.deepEqual(p('ls ~/*'), [['ls', join(home, 'Projects'), join(home, 'docs')]]);
  assert.deepEqual(p('ls ~/.ss?'), [['ls', join(home, '.ssh')]]);
  assert.deepEqual(p('ps aux | head -3'), [
    ['ps', 'aux'],
    ['head', '-3'],
  ]);
  assert.deepEqual(p('ls 2>/dev/null | wc -l'), [['ls'], ['wc', '-l']]);
  assert.deepEqual(p('ls 2>&1'), [['ls']]);
  assert.deepEqual(p('echo a2>/dev/null'), [['echo', 'a2']]);
  assert.equal(typeof p('echo "2">/dev/null'), 'object');
  assert.equal(typeof p('ls |'), 'string');
  assert.equal(typeof p('| ls'), 'string');
  assert.equal(typeof p(''), 'string');
});

test('the masker hides secrets with visible markers', () => {
  const cases: [string, RegExp][] = [
    ['ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789', /\[masked: (API key|secret)\]/],
    ['key: sk-proj-abcdefghijklmnopqrstuvwx', /\[masked: API key\]/],
    ['token ghp_abcdefghijklmnopqrstuvwxyz0123456789', /\[masked: GitHub token\]/],
    ['aws AKIAIOSFODNN7EXAMPLE', /\[masked: AWS key\]/],
    [
      'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      /\[masked: token\]/,
    ],
    [
      '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEA\n-----END OPENSSH PRIVATE KEY-----',
      /^\[masked: private key\]$/,
    ],
    ['-----BEGIN RSA PRIVATE KEY-----\nMIIE', /^\[masked: private key\]$/],
    ['password = hunter2hunter', /password = \[masked: password\]/],
    ['"client_secret": "abcdef123456"', /"client_secret": "\[masked: secret\]"/],
    ['psk=MyWifiPassword', /psk=\[masked: password\]/],
    ['https://bob:s3cretpw@example.com/x', /https:\/\/bob:\[masked: password\]@example\.com/],
    ['Authorization: Bearer abcdefghijklmnopqrstuvwxyz', /Bearer \[masked: token\]/],
    ['card 4111 1111 1111 1111 ok', /card \[masked: card number\] ok/],
  ];
  for (const [s, re] of cases) assert.match(maskSecrets(s), re, s);
  assert.match(
    maskSecrets('MY_VERY_LONG_APPLICATION_NAME_CONFIGURATION_DB_PASSWORD=hunter2hunter'),
    /_PASSWORD=\[masked: password\]/,
  );
  // long runs of word characters, dashes and dots take linear time
  const t0 = Date.now();
  maskSecrets(`${'word-'.repeat(28000)} ${'ab.'.repeat(46000)}`);
  assert.ok(Date.now() - t0 < 500, `masking took ${Date.now() - t0} ms`);
  // ordinary output stays as it is
  for (const s of [
    'Filesystem Size Used Avail Use% Mounted on',
    'max_tokens: 4096',
    'passwd:     files systemd',
    'pid 1734100000000 ok',
    'id 1234 5678 9012 3456',
    'sk-short',
    'The password prompt appeared',
  ])
    assert.equal(maskSecrets(s), s);
});

test('the Obsidian vault is private: a plain read or a command in it asks (the notes category decides)', () => {
  const cfg = mkdtempSync(join(tmpdir(), 'bmo-cfg-'));
  mkdirSync(join(cfg, 'obsidian'));
  mkdirSync(join(home, 'Vault/Inbox'), { recursive: true });
  writeFileSync(join(home, 'Vault/Inbox/a.md'), 'x');
  writeFileSync(join(cfg, 'obsidian/obsidian.json'), JSON.stringify({ vaults: { a: { path: join(home, 'Vault') } } }));
  process.env.XDG_CONFIG_HOME = cfg;
  const o = { home, cwd: home, trust: trust({ level: 'all' }) };
  assert.equal(decideRead(join(home, 'Vault/Inbox/a.md'), o).auto, false);
  assert.equal(decideShell('cat Vault/Inbox/a.md', o).auto, false);
  assert.equal(decideShell('grep -r salut Vault', o).auto, false);
  assert.equal(decideRead(join(home, 'docs/notes.txt'), o).auto, true);
});
