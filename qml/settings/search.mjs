// The settings page's search: the words typed find a setting by its label, its help or its keywords, in French or
// English, accents and small typos forgiven. Pure, no state: the page (SettingsPage.qml) binds to it, and
// test/qml/settings-search.test.ts reads it.
//
// Taken from the Shelf plugin (same author): ~/.config/dms/plugins/shelf/settings/SettingsSearch.js and
// SettingsView.js's group(), themselves from orbitBluetooth. Kept as they are there: the folding one letter at a
// time (each letter keeps its offset, for the highlight), the word splitting without \p{...}, the exact, prefix and
// typo matches, the weights of label, keywords and help, every typed word required, the page's order for ties.
// Added for heyBMO: a French-to-English glossary, the small words that carry no meaning dropped, two typos in a long
// word, the words each result was understood by (the page's chip), and the closest settings when none holds every
// word.

export const MAX_RESULTS = 20;
// A longer query is cut, not refused: the first words are what the user meant
const MAX_QUERY = 64;
// Words beyond these are ignored: every one of them must match, so a long sentence would only ever find nothing
const MAX_WORDS = 6;
// Typos are forgiven from this length on (a short word has too many neighbours), two from the second
const TYPO_FROM = 4;
const TYPO2_FROM = 8;
// Where a word was found counts for more or less
const WEIGHT = { label: 1, keyword: 0.8, help: 0.5 };
// How the word was found: the typed word is the whole word, starts it, or is a typo away
const EXACT = 100;
const PREFIX = 80;
const TYPO = 50;
// A glossary word counts a little less than the word typed; a result holding only some of the words ranks under
// any that holds them all
const GLOSSED = 0.95;
const GLOSSED_NEAR = 0.8;
const PARTIAL = 0.35;
const GLOSS_TYPO_FROM = 6;

// Words that say nothing about a setting, in both languages (folded)
// biome-ignore format: a word list reads best as lines of words
export const STOP = new Set((
    "le la les un une des de du d l a au aux et ou en dans pour sur avec par mon ma mes ton ta tes ce cet cette ces " +
    "je tu il on nous vous veux voudrais peux comment changer modifier mettre regler activer desactiver est quoi " +
    "the of to in for on with my your and or how do i want can change set turn enable disable is it what where bmo his"
).split(" "));

// French words (folded) and what they mean in the page's English. Hand-written: a French word not here finds only
// what its spelling finds. Kept to what the settings speak of.
// biome-ignore format: the glossary reads best as one entry per line
export const GLOSSARY = {
    voix: "voice speak", parler: "speak voice", parle: "speak voice", son: "sound voice audio", muet: "mute silent off",
    silence: "silent off", langue: "language", langage: "language", francais: "french language",
    anglais: "english language", reponse: "reply answer", reponses: "reply answer", repondre: "reply answer",
    raccourci: "shortcut", raccourcis: "shortcut", clavier: "keyboard shortcut", touche: "key shortcut",
    ouvrir: "open", fenetre: "window windows", fenetres: "windows", modele: "model", modeles: "models",
    cerveau: "brain provider", fournisseur: "provider", ia: "ai model brain local", cle: "key", jeton: "token key",
    secours: "failover", bascule: "failover", repli: "failover", panne: "failover fails", memoire: "memory",
    souvenir: "memory remember", souvenirs: "memory remember", retenir: "remember memory", ram: "memory",
    vram: "memory video", video: "video", disque: "disk", stockage: "disk storage", telecharger: "download",
    telechargement: "download", supprimer: "delete remove clear", effacer: "clear erase delete", vider: "clear erase",
    oublier: "forget clear", retirer: "remove", installer: "install", installation: "install",
    dependance: "dependencies", dependances: "dependencies", paquet: "packages dependencies",
    paquets: "packages dependencies", journal: "logs", journaux: "logs", erreur: "errors logs", erreurs: "errors logs",
    autoriser: "allow allowed", autorise: "allowed", autorisations: "permissions", permission: "permission trust",
    permissions: "permissions trust", pressepapiers: "clipboard", presse: "clipboard", papiers: "clipboard",
    copier: "clipboard copy", coller: "clipboard paste", capture: "screenshot", captures: "screenshots",
    ecran: "screen screenshots", confiance: "trust", danse: "dance", danser: "dance", musique: "music",
    chanson: "song music", visage: "face", tete: "face", ile: "island", ilot: "island", fermee: "closed",
    tenue: "outfit", habit: "outfit", vetement: "outfit", pull: "outfit sweater winter", hiver: "winter outfit",
    noel: "winter outfit", bonnet: "winter outfit", echarpe: "winter outfit", dictee: "dictation",
    dicter: "dictation", micro: "microphone mic dictation", dictionnaire: "dictionary", mot: "words", mots: "words",
    remplacement: "replacements", remplacements: "replacements", appris: "learned", apprendre: "learned",
    ecoute: "listening listen", ecouter: "listening listen", mains: "hands free", libres: "hands free",
    historique: "history", conversation: "conversation", conversations: "conversations history",
    apparence: "look appearance", style: "look motion", animation: "motion animation", mouvement: "motion",
    fluide: "smooth", local: "local", locale: "local", hors: "offline", ligne: "offline", gratuit: "free",
    carte: "card", toujours: "always", demander: "ask", commande: "commands", commandes: "commands",
    appli: "apps", applis: "apps", application: "apps", applications: "apps", batterie: "battery",
    pile: "battery", chargeur: "charger", secret: "secrets key", prive: "private", securite: "safety trust",
    moteur: "engine", expressive: "expressive", legere: "light", curseur: "cursor", taper: "typed type",
    ecrire: "typed type", redemarrer: "restart", demon: "daemon", dossier: "folders", dossiers: "folders",
    fichier: "files folders", fichiers: "files folders", reglage: "settings", reglages: "settings",
    synchro: "sync", synchronise: "sync", notif: "notifications", notifs: "notifications",
    deranger: "disturb notifications", reflechir: "thinking", reflechit: "thinking", catalogue: "catalogue",
    recommande: "recommended", contexte: "context", systeme: "system", admin: "admin", sudo: "admin",
    vitesse: "speed", rapide: "quick speed", rapides: "quick speed", abonnement: "subscription",
    serveur: "server url", adresse: "url server", tester: "test", essai: "test", epingler: "pin pinned",
    outils: "tools", lent: "speed", branchement: "charger plug", depot: "github source",
    source: "source github", propos: "about", lien: "link github", veille: "standby sleep idle",
};

// Accents are dropped and case is folded one character at a time, so every letter keeps the offset it has in the
// original text (the highlight needs it). "" for a combining mark on its own (a decomposed accent).
function fold(ch) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) return ch.toLowerCase();
    const base = ch
        .normalize("NFD")
        .replace(/[\u{300}-\u{36f}]/gu, "")
        .toLowerCase();
    return base.length ? base[0] : "";
}

// A letter or a digit of any script; everything else separates words. Written as ranges because the engine behind
// QML does not take \p{...} on every Qt version.
function isWord(ch) {
    const code = ch.charCodeAt(0);
    if (code < 0x80) return (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    return code >= 0xc0 && !(code >= 0x2000 && code <= 0x206f) && !(code >= 0x3000 && code <= 0x303f);
}

// The words of a text: [{ t: folded word, at: offset of each of its letters in the text }]
export function words(text) {
    const out = [];
    let cur = null;
    for (let i = 0; i < text.length; i++) {
        const f = fold(text[i]);
        // a combining mark belongs to the letter before it
        if (f === "") continue;
        if (isWord(f)) {
            if (!cur) {
                cur = { t: "", at: [] };
                out.push(cur);
            }
            cur.t += f;
            cur.at.push(i);
        } else cur = null;
    }
    return out;
}

// The edits (a letter added, dropped, changed, or two swapped) from a to b, or max + 1 once over max. Small
// words only: the table is a few dozen cells.
function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev2 = null;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        let low = i;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
            if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
                d = Math.min(d, prev2[j - 2] + 1);
            row.push(d);
            low = Math.min(low, d);
        }
        if (low > max) return max + 1;
        prev2 = prev;
        prev = row;
    }
    return prev[b.length];
}

// How a typed word matches one word of a text: { score, to, typo } with `to` the number of letters of the text's
// word to highlight, or null for no match
function match(q, w) {
    if (w === q) return { score: EXACT, to: q.length, typo: false };
    if (w.startsWith(q)) return { score: PREFIX, to: q.length, typo: false };
    if (q.length >= TYPO_FROM) {
        const max = q.length >= TYPO2_FROM ? 2 : 1;
        if (distance(q, w, max) <= max) return { score: TYPO, to: w.length, typo: true };
        // a typo in a word being typed still counts: compare with the same length of the word
        if (w.length > q.length && distance(q, w.slice(0, q.length), 1) <= 1)
            return { score: TYPO, to: q.length, typo: true };
    }
    return null;
}

function ranges(list, picks) {
    const spans = picks.map((p) => [list[p.word].at[0], list[p.word].at[p.to - 1] + 1]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const s of spans) {
        const last = out[out.length - 1];
        if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
        else out.push(s);
    }
    return out;
}

// What a typed word can stand for: itself, and the English of a glossary word it is, starts or misspells.
// [{ q, factor, via }]: via is the typed word when the glossary gave q
// A glossary word met exactly wins; else its start, a longer form ("dictees") or, from GLOSS_TYPO_FROM letters, a
// typo of it ("dicsionnaire"): a shorter word has false friends ("video" is one letter from "vider")
function meanings(typed) {
    const out = [{ q: typed.t, factor: 1, via: "" }];
    const exact = typed.t in GLOSSARY;
    for (const key in GLOSSARY) {
        const m = match(typed.t, key);
        let factor = 0;
        if (m?.score === EXACT) factor = GLOSSED;
        else if (
            !exact &&
            ((m && (!m.typo || typed.t.length >= GLOSS_TYPO_FROM)) || (typed.t.length >= 5 && typed.t.startsWith(key)))
        )
            factor = GLOSSED_NEAR;
        if (factor) for (const e of GLOSSARY[key].split(" ")) out.push({ q: e, factor, via: typed.text });
    }
    return out;
}

// Folds the entries once; search() takes the result so typing does not fold the same help texts again at every key
export function prepare(entries) {
    const list = [];
    for (const e of Array.isArray(entries) ? entries : []) {
        if (!e || typeof e.id !== "string" || typeof e.label !== "string") continue;
        list.push({
            id: e.id,
            label: words(e.label),
            help: words(typeof e.help === "string" ? e.help : ""),
            keywords: (Array.isArray(e.keywords) ? e.keywords : []).filter((k) => typeof k === "string").map(words),
        });
    }
    return { list };
}

// How one typed word, through its meanings, is found in one setting: the best score over its label, keywords and
// help, the words to highlight, and how it was understood ("voix → voice", "dicsionary → dictionary")
function scan(alts, typed, item) {
    const out = { score: 0, label: [], help: [], how: "" };
    for (const alt of alts) {
        const visit = (list, kind, marks) => {
            list.forEach((w, i) => {
                const m = match(alt.q, w.t);
                if (!m) return;
                const score = m.score * WEIGHT[kind] * alt.factor;
                if (marks) marks.push({ word: i, to: m.to });
                if (score > out.score) {
                    out.score = score;
                    out.how = alt.via ? alt.via + " → " + alt.q : m.typo ? typed.text + " → " + w.t : "";
                }
            });
        };
        visit(item.label, "label", out.label);
        for (const k of item.keywords) visit(k, "keyword", null);
        visit(item.help, "help", out.help);
    }
    return out;
}

// "presse → clipboard" and "papiers → clipboard" read as one chip: "presse papiers → clipboard"
function understood(list) {
    const by = new Map();
    for (const h of list) {
        const [from, to] = h.split(" → ");
        if (!by.has(to)) by.set(to, []);
        if (!by.get(to).includes(from)) by.get(to).push(from);
    }
    return [...by].map(([to, from]) => from.join(" ") + " → " + to);
}

// Ranked results for `query`: [{ id, score, all, label: [[from, to)...], help: [...], how: [...] }], the ranges being
// offsets in the entry's label and help, ready to be highlighted. `source` is the entries or what prepare() made of
// them. Every meaningful word must be found; when no setting holds them all, the ones holding some come, with all
// false. Nothing for an empty query; no regular expression is built from it.
export function search(source, query) {
    if (typeof query !== "string") return [];
    const cut = query.slice(0, MAX_QUERY);
    const typed = words(cut)
        .filter((w) => !STOP.has(w.t))
        .slice(0, MAX_WORDS)
        .map((w) => ({ t: w.t, text: cut.slice(w.at[0], w.at[w.at.length - 1] + 1) }));
    if (typed.length === 0) return [];
    const prepared = Array.isArray(source) ? prepare(source) : source;
    const items = prepared && Array.isArray(prepared.list) ? prepared.list : [];
    const alts = typed.map(meanings);
    const found = [];
    items.forEach((item, order) => {
        let score = 0;
        let hits = 0;
        const label = [];
        const help = [];
        const how = [];
        typed.forEach((t, i) => {
            const hit = scan(alts[i], t, item);
            if (hit.score === 0) return;
            hits++;
            score += hit.score;
            label.push(...hit.label);
            help.push(...hit.help);
            if (hit.how) how.push(hit.how);
        });
        if (hits)
            found.push({
                order,
                id: item.id,
                score,
                all: hits === typed.length,
                label: ranges(item.label, label),
                help: ranges(item.help, help),
                how: understood(how),
            });
    });
    const whole = found.filter((f) => f.all);
    const list = whole.length ? whole : found.map((f) => Object.assign(f, { score: f.score * PARTIAL }));
    // equal scores keep the order of the page, so the list never shuffles
    list.sort((a, b) => b.score - a.score || a.order - b.order);
    return list
        .slice(0, MAX_RESULTS)
        .map((f) => ({ id: f.id, score: f.score, all: f.all, label: f.label, help: f.help, how: f.how }));
}

// What the page needs to know about the results: how many per section, the best of each (what a click on the rail
// opens), and the first (what Enter opens). `byId` maps an id to its entry (its section).
export function group(results, byId) {
    const out = { counts: {}, firsts: {}, first: null };
    for (const r of Array.isArray(results) ? results : []) {
        const section = byId[r.id]?.section;
        if (!section) continue;
        out.counts[section] = (out.counts[section] || 0) + 1;
        if (!out.firsts[section]) out.firsts[section] = r.id;
        if (out.first === null) out.first = { id: r.id, section };
    }
    return out;
}

// A text with its ranges wrapped in before and after, the rest escaped for a rich text label
export function marked(text, spans, before, after) {
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    let out = "";
    let at = 0;
    for (const [from, to] of spans ?? []) {
        out += esc(text.slice(at, from)) + before + esc(text.slice(from, to)) + after;
        at = to;
    }
    return out + esc(text.slice(at));
}
