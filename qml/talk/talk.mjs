// Talk mode's pure parts (Talk.qml, TalkSheet.qml): what a press of Super+Space turns out to be, the states and
// their sizes in the Island, how long a reply stays to be read, the guard on an approval's keys, and what makes a
// reply too rich for the small sheet. Tested by test/qml/talk.test.ts.

// a hold shows the Island from here; a release before it is a tap, which opens DMS's launcher instead
export const OPEN_MS = 700;
// no keyboard yet by then: BMO cannot see the release, so the press is read as a tap
export const FOCUS_MS = 1000;
// a hold stops by itself after a minute
export const HOLD_MS = 60000;
// an approval ignores Enter and Esc this long after it shows
export const ARM_MS = 400;
// after the last sentence's sound, his pill waits this long before it folds
export const QUIET_MS = 1000;
// while his turn still runs, his pill waits this long for the next sentence (the expressive voice makes each in
// seconds), so it does not fold and come back between them
export const LINGER_MS = 15000;
// "Nothing heard" and the other problems stay this long
export const PROBLEM_MS = 2500;
// a rich reply waits this long to be opened
export const RICH_MS = 15000;

// What a press is so far, from when it started (pressAt), when Super was let go (0: not seen) and when BMO got the
// keyboard (0: not yet), at now: "wait", "tap" (the launcher), "show" (the hold's Island) or "end" (the hold is over).
// A tap let go before BMO has the keyboard (under ~100 ms) brings no release at all: it shows as a hold, which Esc or
// a second Super+Space ends.
export function pressOutcome(pressAt, releaseAt, focusAt, now) {
    if (releaseAt) return releaseAt - pressAt < OPEN_MS ? "tap" : "end";
    if (now - pressAt < OPEN_MS) return "wait";
    if (focusAt) return "show";
    return now - pressAt < FOCUS_MS ? "wait" : "tap";
}

// The states and what moves them on; an event a state does not list changes nothing
const NEXT = {
    idle: { press: "pressed" },
    pressed: { show: "listening", wake: "waking", tap: "idle", error: "micbusy", cancel: "idle" },
    listening: { release: "transcribing", error: "micbusy", cancel: "idle" },
    waking: { up: "listening", release: "silence", error: "micbusy", cancel: "idle" },
    transcribing: { heard: "review", silence: "silence", error: "micbusy", cancel: "idle" },
    review: { send: "working", press: "pressed", cancel: "idle" },
    working: { speaking: "voice", reply: "reply", rich: "rich", ask: "approval", cancel: "idle" },
    voice: { ask: "approval", quiet: "idle", rich: "rich", cancel: "idle" },
    reply: { ask: "approval", speaking: "voice", timeout: "idle", press: "pressed", cancel: "idle" },
    rich: { ask: "approval", timeout: "idle", press: "pressed", cancel: "idle" },
    approval: { answered: "working", cancel: "idle" },
    silence: { timeout: "idle", press: "pressed", cancel: "idle" },
    micbusy: { type: "review", timeout: "idle", press: "pressed", cancel: "idle" },
};
export function next(state, event) {
    return NEXT[state]?.[event] ?? state;
}

// the states that take the keyboard (Esc, the field, Allow and Deny); the hold's own come through Talk's catcher
export const KEYED = ["transcribing", "review", "approval"];
// the states drawn in the Island ("pressed" draws nothing: it may be a tap)
export const SHOWN = Object.keys(NEXT).filter((s) => s !== "idle" && s !== "pressed");

// The sheet's size, [width, height], as DMS is told it: lines of text in the field or his words (1 to 4, then it
// scrolls or elides), command rows while he works (newest last, then they scroll), a wrapped row of buttons
export function sizeOf(state, lines = 1, rows = 1, wrapped = false) {
    const extra = (n) => 24 * (Math.min(4, Math.max(1, n)) - 1);
    if (state === "review") return [600, 124 + extra(lines)];
    // no command yet: the question and the wave alone, beside his face
    if (state === "working") return rows ? [600, Math.min(220, 150 + 30 * (rows - 1))] : [600, 92];
    if (state === "reply") return [600, Math.min(220, 124 + extra(lines))];
    if (state === "approval") return [640, 224 + (wrapped ? 48 : 0)];
    if (state === "rich") return [600, 144];
    return [448, 92];
}

// His pill in the closed Island stays while he speaks (speaking), QUIET_MS after the last sound (quietMs: since it
// ended), and while his turn still runs (busy) LINGER_MS for the next sentence
export function voiceHolds(speaking, quietMs, busy) {
    return speaking || quietMs < QUIET_MS || (busy && quietMs < LINGER_MS);
}

// How long a muted reply stays: about 200 words a minute and 2.5 s to find it, 4 to 15 s; half again with reduced
// motion
export function readMs(text, reduced = false) {
    const ms = Math.min(15000, Math.max(4000, 2500 + 55 * String(text ?? "").length));
    return reduced ? ms * 1.5 : ms;
}

// An approval's Enter or Esc counts only once it has shown ARM_MS, and never as a key's auto-repeat (the Enter that
// sent the message, still down)
export function keyArmed(shownAt, now, autoRepeat) {
    return !autoRepeat && now - shownAt >= ARM_MS;
}

// What the small sheet cannot show: a table, a picture, a long list, code over 4 lines. null: it fits.
// {kind, icon, title, gist}: the kind's Material icon, a title in his words, the reply's first plain line.
export function kindOf(reply) {
    const text = String(reply ?? "");
    const lines = text.split("\n");
    const rows = lines.filter((l) => /^\s*\|.*\|\s*$/.test(l) && !/^\s*\|[\s:|-]+\|\s*$/.test(l));
    const code = /```[^\n]*\n([\s\S]*?)```/.exec(text);
    const items = lines.filter((l) => /^\s*([-*+]|\d+[.)])\s+\S/.test(l));
    const gist =
        plain(text)
            .split("\n")
            .map((l) => l.trim())
            .find((l) => l && !/^[|!]/.test(l) && !/^([-*+]|\d+[.)])\s/.test(l)) ?? "";
    let kind = null;
    if (rows.length >= 2) kind = { kind: "table", icon: "table_chart", title: `A table: ${rows.length - 1} rows` };
    else if (/!\[[^\]]*\]\([^)]+\)/.test(text)) kind = { kind: "image", icon: "image", title: "A picture" };
    else if (code && code[1].trim().split("\n").length > 4)
        kind = { kind: "code", icon: "code", title: `Code: ${code[1].trim().split("\n").length} lines` };
    else if (items.length > 5) kind = { kind: "list", icon: "list", title: `A list: ${items.length} items` };
    return kind && Object.assign(kind, { gist });
}

// a reply's line without its Markdown marks, for his screen
export function plain(text) {
    return String(text ?? "")
        .replace(/```[\s\S]*?```/g, "")
        .replace(/^\s{0,3}#{1,6}\s+/gm, "")
        .replace(/\*\*|__|`/g, "")
        .replace(/\[([^\]]*)\]\([^)]+\)/g, "$1")
        .trim();
}
