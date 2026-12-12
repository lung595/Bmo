// The charger rule, plain so node can test it (test/qml/recharge.test.ts). st: what the last call
// returned (start with { armed: true, plugged: <now> }); s: plugged, level (%), threshold (DMS's low
// battery), dnd, fullscreen. A plug-in at or under the threshold plays the swap once per discharge:
// it arms again once the level is over the threshold. DND or fullscreen skip it and keep it armed.
export function next(st, s) {
    const low = s.level > 0 && s.level <= s.threshold;
    const play = s.plugged && !st.plugged && st.armed && low && !s.dnd && !s.fullscreen;
    return { "armed": !play && (st.armed || !low), "plugged": s.plugged, "play": play };
}
