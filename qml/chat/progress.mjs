// How far a command's output says it is: curl's meter, wget's bar, dnf's steps, flatpak, pip, or a last "45%".
// Pure: node tests it (test/qml/progress.test.ts). null when the output shows no progress.

const SIZE = "[\\d.]+[kKMGT]?i?B?";
// curl: "  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current", then rows, which a narrow
// output view may have wrapped: % total % received % xferd dload upload total spent left current
const CURL = new RegExp(
    `(\\d{1,3})\\s+(${SIZE})\\s+(\\d{1,3})\\s+(${SIZE})\\s+\\d{1,3}\\s+${SIZE}\\s+(${SIZE})\\s+${SIZE}\\s+([\\d:-]+)\\s+([\\d:-]+)\\s+([\\d:-]+)\\s+(${SIZE})`,
    "g",
);
// dnf5 and others: "[ 3/120]"
const STEP = /\[\s*(\d+)\s*\/\s*(\d+)\s*\]/g;
// wget: "45%[====>   ] 123.4M  9.12MB/s  eta 2m 27s", flatpak, pip: "45.2/100.0 MB 9.1 MB/s eta 0:00:07", "45%"
const PCT = /(\d{1,3}(?:[.,]\d+)?)\s?%/g;
const RATE = /(\d+(?:[.,]\d+)?\s?[kKMGT]i?B\/s)/g;
const ETA = /\beta\s+([\dhms: ]+?)\s*$/im;
const PAIR = /(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\s?([kKMGT]i?B)\b/g;

// Qt's JavaScript has no matchAll: the last match of a global regex
const last = (re, s) => {
    let m = null;
    re.lastIndex = 0;
    for (let x = re.exec(s); x; x = re.exec(s)) {
        m = x;
        if (!x[0]) re.lastIndex++;
    }
    return m;
};
// "0:02:27" or "--:--:--" to "2:27"
const clock = (t) => (/\d/.test(t) ? t.replace(/^0:0?|^00:/, "").replace(/^0(?=\d:)/, "") : "");

export function progressOf(out) {
    if (!out) return null;
    const tail = out.slice(-1500);
    const curl = last(CURL, tail);
    if (curl && +curl[3] <= 100)
        return { pct: +curl[3], done: curl[4], total: curl[2], speed: `${curl[9]}/s`, eta: clock(curl[8]), step: "" };
    const lines = tail.split(/[\r\n]+/).filter((l) => l.trim());
    const line = lines[lines.length - 1] ?? "";
    const step = last(STEP, line) ?? last(STEP, tail);
    const pct = last(PCT, line);
    const pair = last(PAIR, line);
    const rate = last(RATE, line);
    const eta = line.match(ETA);
    const p = pct ? Math.min(100, Number(pct[1].replace(",", "."))) : pair ? (100 * +pair[1]) / +pair[2] : null;
    if (p === null && !step) return null;
    return {
        pct: p ?? (100 * +step[1]) / +step[2],
        done: pair ? `${pair[1]} ${pair[3]}` : "",
        total: pair ? `${pair[2]} ${pair[3]}` : "",
        speed: rate ? rate[1].replace(/\s/, " ") : "",
        eta: eta ? eta[1].trim() : "",
        step: step ? `${step[1]}/${step[2]}` : "",
    };
}

// The line under the bar: 23 % · 397.5M of 1.68G · 9.27M/s · 2:27 left
export function progressLine(p) {
    return [
        `${Math.floor(p.pct)} %`,
        p.step,
        p.done && p.total ? `${p.done} of ${p.total}` : "",
        p.speed,
        p.eta ? `${p.eta} left` : "",
    ]
        .filter(Boolean)
        .join(" · ");
}
