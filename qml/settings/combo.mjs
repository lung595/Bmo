// A key pressed in Settings › General › Shortcuts, as niri writes its binds (xkb key names, niri's modifier names):
// Qt's key and modifiers in, "Ctrl+Shift+B" out; null for a modifier alone or a key niri's binds do not take.
// Read by ShortcutKeys.qml, tested by test/qml/combo.test.ts. Qt's numbers are written out: a .mjs has no Qt.

// Qt.ShiftModifier, ControlModifier, AltModifier, MetaModifier (Super on Linux), in niri's order
const MODS = [
    [0x10000000, "Super"],
    [0x04000000, "Ctrl"],
    [0x08000000, "Alt"],
    [0x02000000, "Shift"],
];
// Shift, Ctrl, Meta, Alt, Caps Lock, Num Lock, Scroll Lock, Super L and R, Hyper L and R, AltGr
const ALONE = [
    0x01000020, 0x01000021, 0x01000022, 0x01000023, 0x01000024, 0x01000025, 0x01000026, 0x01000053, 0x01000054,
    0x01000056, 0x01000057, 0x01001103,
];
const NAMED = {
    32: "Space",
    16777217: "Tab",
    16777220: "Return",
    16777221: "Return",
    16777222: "Insert",
    16777223: "Delete",
    16777224: "Pause",
    16777225: "Print",
    16777232: "Home",
    16777233: "End",
    16777234: "Left",
    16777235: "Up",
    16777236: "Right",
    16777237: "Down",
    16777238: "Page_Up",
    16777239: "Page_Down",
    44: "Comma",
    46: "Period",
    47: "Slash",
    59: "Semicolon",
    39: "Apostrophe",
    91: "BracketLeft",
    92: "Backslash",
    93: "BracketRight",
    45: "Minus",
    61: "Equal",
    96: "Grave",
};
// with Shift held Qt gives the shifted sign; niri binds the key under it (shortcut: a US layout's signs, the others
// come out as a key niri may not know, and niri validate refuses it then)
const SHIFTED = {
    33: "1",
    64: "2",
    35: "3",
    36: "4",
    37: "5",
    94: "6",
    38: "7",
    42: "8",
    40: "9",
    41: "0",
    95: "Minus",
    43: "Equal",
    60: "Comma",
    62: "Period",
    63: "Slash",
    58: "Semicolon",
    34: "Apostrophe",
    123: "BracketLeft",
    124: "Backslash",
    125: "BracketRight",
    126: "Grave",
};

export function keyName(key) {
    if (key >= 0x41 && key <= 0x5a) return String.fromCharCode(key);
    if (key >= 0x30 && key <= 0x39) return String.fromCharCode(key);
    // F1 to F35
    if (key >= 0x01000030 && key <= 0x01000052) return "F" + (key - 0x01000030 + 1);
    // Backtab is Shift+Tab
    if (key === 0x01000002) return "Tab";
    return NAMED[key] ?? SHIFTED[key] ?? null;
}

export function comboOf(key, modifiers) {
    if (ALONE.includes(key)) return null;
    const name = keyName(key);
    if (!name) return null;
    return MODS.filter(([bit]) => modifiers & bit)
        .map(([, mod]) => mod)
        .concat(name)
        .join("+");
}

// the combo's keys, one cap each ("Mod" is Super)
export function capsOf(combo) {
    return combo ? combo.split("+").map((k) => (k === "Mod" ? "Super" : k.replace("_", " "))) : [];
}
