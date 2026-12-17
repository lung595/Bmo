// His pill in the closed Island (VoicePill.qml, Voiced.qml): how long it stays after his voice ends. Tested by test/qml/pill.test.ts.

// the pill stays this long after his last sentence, then folds
export const QUIET_MS = 1000;
// and this long while his turn runs, for the next sentence
export const LINGER_MS = 15000;

// he speaks, or did a moment ago, or is still working on the next sentence
export function voiceHolds(speaking, quietMs, busy) {
    return speaking || quietMs < QUIET_MS || (busy && quietMs < LINGER_MS);
}
