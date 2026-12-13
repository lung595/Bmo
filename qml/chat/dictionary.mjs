// The chat's dictionary panel, its pure part: what its field adds.

// "heard → written" (or -> or =>) is a replacement, anything else a word; null when one side of the arrow is empty
export function entryOf(text) {
    const t = text.trim();
    const pair = t.split(/\s*(?:→|->|=>)\s*/);
    if (pair.length === 1) return t ? { addWord: t } : null;
    return pair.length === 2 && pair[0] && pair[1] ? { addRule: { heard: pair[0], written: pair[1] } } : null;
}
