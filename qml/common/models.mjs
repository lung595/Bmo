// The brains as the chat's menu and the settings show them: models grouped by provider, a model's short facts,
// and the search of a long list. Plain functions, tested by node (test/qml/models.test.ts).

// Every provider in the daemon's order, each with its models from the list given (empty groups left out)
export function groups(models, providers) {
    const out = [];
    for (const p of providers ?? []) {
        const list = (models ?? []).filter((m) => m.provider === p.id);
        if (list.length) out.push({ id: p.id, name: p.name, kind: p.kind, ready: p.ready, models: list });
    }
    return out;
}

// 128000 → "128k", 1048576 → "1M"
export function tokens(n) {
    if (!n) return "";
    if (n >= 1e6) return +(n / 1e6).toFixed(1) + "M";
    if (n >= 1e3) return Math.round(n / 1e3) + "k";
    return String(n);
}

const usd = (n) => "$" + (n >= 10 ? Math.round(n) : +n.toFixed(2));

// What a menu row says under the name: its context, its price per million tokens in/out (free for a local one)
export function facts(m) {
    const out = [];
    if (m.about) out.push(m.about);
    if (m.window) out.push(tokens(m.window) + " context");
    if (m.price) out.push(m.price.in === 0 && m.price.out === 0 ? "free" : usd(m.price.in) + " / " + usd(m.price.out));
    return out.join(" · ");
}

// The models whose id or name has every word of the query; the pinned ones first, then by name; at most `max`
export function search(models, query, pinned, max) {
    const words = (query ?? "")
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w);
    const pin = (m) => isPinned(pinned, m.provider, m.id);
    const hit = (models ?? []).filter((m) => {
        const hay = (m.id + " " + m.name).toLowerCase();
        return words.every((w) => hay.includes(w));
    });
    hit.sort((a, b) => pin(b) - pin(a) || a.name.localeCompare(b.name));
    return max ? hit.slice(0, max) : hit;
}

// Pinned: in the list of references
export function isPinned(pins, provider, id) {
    return (pins ?? []).some((r) => r.provider === provider && r.model === id);
}
