# BMO terminal: design spec

Redesign of the `bmo` command (today: `daemon/src/term/`). Design only: no code in this folder, nothing built yet.

| File | What it is |
|---|---|
| `maquette.html` | The mockups as real cell grids (open it in a browser; page text in French). `?only=<id>` shows one mockup alone. |
| `screenshots/NN-<id>.png` | Each mockup rendered headless at 2x. |
| `SPEC.md` | This file. |

Mockup ids: `idle`, `thinking`, `streaming`, `ask`, `cards`, `slash`, `history`, `model`, `error`, `exit`, `oneshot`, `medium`, `narrow-idle`, `narrow-stream`, `narrow-ask`, `narrow-exit`, `narrow-256`, `plain`, `sprites`.

Sources read: `daemon/src/term/*` (frames, cells, stage, ask, chat), `qml/chat/*` (ReplyScreen, CommandRow, AskCard, Composer, InfoStrip, SlashMenu, ModelMenu, `slash.mjs`, `exchanges.mjs`), `qml/common/M3E.qml`, `qml/common/models.mjs`, `qml/face/ink.mjs`, `qml/mini/pixel.mjs`, `shared/protocol.ts`, `shared/trust.ts`. BMO in the mockups is his real drawing: the renders in `test/render/out` and `test/render/ref`, shrunk with the algorithm of `frames.ts` (`shrink`) and turned into half blocks as `cells.ts` does.

## 1. Principles

1. The Island's chat, in cells. Same parts in the same places: BMO left, the exchange in a rounded panel right, the field over the full width, the numbers under it. Same words (`Write to BMO…`, `↪ answered by …`, `Ask the big model`, `Always allow …`).
2. A sober base. Replies are in the terminal's own foreground colour on its own background. Colour marks roles only: BMO's green for his chrome, yellow for commands, red for errors.
3. BMO is the only thing that plays. Everything else moves only when its content changes.
4. As practical as Claude Code: the keyboard does everything, the conversation is real text in the scrollback, Esc interrupts.
5. Nothing internal on screen. A tool call is a card, never a `[BMO did: …]` line.

## 2. Screen model: a live block at the bottom, text above

**Recommended (open question 1):** `bmo` does not take the whole screen. It draws one *live block* on the last rows of the terminal and leaves everything above to the terminal, as `ask.ts` already does for `bmo "question"` and as Claude Code does.

- The live block holds: the stage (BMO and the panel), the input bar, the status bar.
- The panel shows **one exchange**: the current one (as the Island's screen does). `←` / `→` on an empty field show an older or newer one, `n/N` in the panel's top edge says which.
- When a new message is sent, the exchange that was in the panel is **committed**: written once, as plain styled text over the full width, just above the live block (section 4.9). From then on it belongs to the terminal: native scroll, selection, copy and search work on it.
- The block is bottom-anchored. At start `bmo` scrolls the screen so that the status bar sits on the last row. The blank rows this leaves under the shell prompt are filled first by committed exchanges; the screen scrolls only once they are full. The input bar therefore never moves when an exchange is committed.
- Nothing is printed from the Island's older history at start: the panel shows the last exchange, the rest is reached with `←`.
- On exit the block is erased and the last exchange is committed. BMO goes, the text stays.

Consequence: one renderer for both modes. `bmo "question"` is the same block without the input bar (section 4.10).

Every frame is written inside synchronized output (`CSI ? 2026 h` … `l`) where the terminal has it, with relative cursor moves from the block's top-left, so the block survives the screen scrolling (the technique of `ask.ts`).

## 3. Layout grid

One cell = one character. BMO is drawn with half blocks: two pixels per cell, so his pixels are square in a usual font (cell about 1:2).

### 3.1 Wide: side by side

```
col 0 1                           29 31                                          cols-1
    ┌─┬───────────────────────────┬──┬──────────────────────────────────────────────┐
    │ │                           │  │╭─ 11:35 · command ─────────────────── 8/8 ─╮│  stage
    │ │   BMO  28 x 20 cells (L)  │  ││  > YOUR WORDS                             ││  (20 rows,
    │ │   21 x 15 cells (M)       │  ││  ▸ cards                                  ││   grows up)
    │ │   bottom-aligned          │  ││  reply text                               ││
    │ │                           │  │╰────────────────────────────────────────────╯│
    ├─┴───────────────────────────┴──┴──────────────────────────────────────────────┤
    │╭────────────────────────────────────────────────────────────────────────────╮│  input bar
    ││ › Write to BMO…                                                            ││  (3 rows,
    │╰─ hints ──────────────────────────────────── Fast · model ▾ · Enter send ───╯│   up to 10)
    │ ● 78 tok/s · 29.3k / 224 tokens · $0.001 · ━━━━━ 3% context     cwd · mode · FR │  status (1 row)
    └────────────────────────────────────────────────────────────────────────────────┘
```

- Left column: 1 blank column, BMO, 2 blank columns. Width 31 (L) or 24 (M).
- Panel: from the left column to the last column. Inner text width = panel width − 4 (1 border + 1 padding each side), capped at 100 columns.
- Input bar and status bar: full width. The panel's right edge and the input bar's right edge are the same column.
- BMO is bottom-aligned in the stage: he stands on the input bar. When the panel grows upward he stays where he is.

### 3.2 Narrow: stacked

```
 ▄▄▄▄▄▄▄▄▄▄▄▄▄▄
█ small face   █   BMO · talking
█ 16 x 5 cells █   11:35 · command · 8/8
█              █    run_shell
 ▀▀▀▀▀▀▀▀▀▀▀▀▀▀
╭──────────────────────────────────────────────────────────────────────────────╮
│ the panel, full width                                                        │
╰──────────────────────────────────────────────────────────────────────────────╯
╭──────────────────────────────────────────────────────────────────────────────╮
│ › Write to BMO…                                                              │
╰─ / cmds · @ file ───────────────────────────── Fast · Sonnet 5.5 ▾ · Enter send ─╯
 ● 78 tok/s · 29.3k/224 · $0.001 · ━━━━━ 3% ctx            heyBMO · reads auto · FR
```

The face strip is 5 rows. Right of the face, from column 19: line 1 `BMO · <state>`, line 2 the exchange's time, topic and `n/N` (so the panel's top edge carries no title here), line 3 the chips of the tools at work.

### 3.3 Breakpoints

| Columns | Rows | Layout | BMO | Mockup |
|---|---|---|---|---|
| ≥ 120 | ≥ 30 | side by side | L, 28 × 20 cells (today's frames, 9 px of the drawing per pixel) | `idle` … `oneshot` |
| ≥ 100 | ≥ 22 | side by side | M, 21 × 15 cells (12 px per pixel) | `medium` |
| ≥ 60 | ≥ 16 | stacked | S, face of 16 × 5 cells | `narrow-*` |
| ≥ 40 | ≥ 10 | stacked, no face | none; `BMO · <state>` goes in the panel's top edge | — |
| less, or not a TTY | | plain text (section 4.11) | none | `plain` |

The first row whose two conditions hold wins. Open question 2: whether L is wanted at all ("not too big"), or M from 100 columns up.

### 3.4 Heights

- Stage height = BMO's height (20, 15) by default. In the stacked layout the panel takes `rows − 5 − input − 1`.
- **The panel grows upward** when its content needs more rows, one row at a time, up to `rows − input − 1 − 2` (two rows of the scrollback always stay in sight). Past that it scrolls inside and follows its end. It never shrinks during an exchange; it is back to the default height when the next exchange starts (the committed text takes the room). Mockup `cards` shows a panel grown to 28 rows.
- The input bar is 3 rows for one line of text and grows by one row per line up to 8 lines; then the text scrolls inside it. When it grows, the stage rises with it.
- The status bar is always the last row.

### 3.5 Resize

On `SIGWINCH`: erase the live block, pick the layout again, redraw at once (no animation). Committed text above is left to the terminal's own reflow. A draft, an open menu and a pending card survive a resize.

## 4. Components

### 4.1 BMO

| State | What plays (clips of `frames.ts`) | S face |
|---|---|---|
| Idle | `idle` loop (breathing, blinks) | `idle`, a `blink` about every 4 s |
| Thinking, a tool runs | `busy` (he dances on the spot) | `think`, three dots beside `BMO · thinking` |
| Words stream | `talk` while a `delta` came in the last 400 ms or a `mouth` event says so, else `busy` | `talk` / `idle` alternate at 6 Hz |
| A card waits | `idle`, and nothing else: he waits with you | `ask` |
| `act` event (move, mood, skate), `hey`, `rizz`, `sing` | that clip once, queued, at most 5 in a row, as today | the nearest face (`happy` for a move) for its length |
| Error | a sad face once (2 s), then `idle` (needs a sad clip, see section 9) | `sad` |
| `/dance` | `groove` | `happy` |
| Leaving | `wave`, 0.8 s, then the block is erased | `happy` |
| At rest (60 s without a key or an event) | the idle clip's first frame, the timer stopped | `idle` |

His column is his: no text, no menu and no card is ever drawn over him. A `rizz` line is a chip in the panel (`BMO: "…"`), not a bubble over his head.

### 4.2 Conversation panel

A rounded box (`╭─╮│╰─╯`) in `outlineVariant`. No background fill: the terminal's own background shows through, so a selection carries no painted spaces.

Top edge, left: `11:35 · command` (time in bold `onSurface`, the topic from `topicOf`: the first tool's word, else your first three words). Top edge, right: `8/8`, the exchange's place in the timeline; when it is not the newest, `8/9 · → now`.

Content, top to bottom, one blank row between groups:

1. **Your line**: `> YOUR WORDS`, capitals, bold, in his body's teal (`ink.top`). One line, cut with `…` (the whole text is in the scrollback once committed).
2. **Cards** of the turn, in order (section 4.3). With 5 rows or more, the Island's rule: the reply first, the auto ones folded under `▸ 3 auto commands`.
3. **The reply**: terminal foreground. Markdown is drawn, not shown: **bold** as bold, `code` in `secondary` without the backticks, lists with `-`, a code block indented 2 with a `│` in `outlineVariant` on its left and its text in `#cfe9da`, a link underlined (OSC 8). A table is drawn with light box lines, numbers right-aligned (as `exchanges.mjs` decides). `bars` and `gauge` blocks draw as rows of `█` in `primary` with the label left and the value right. French spacing: never break a line before `? ! : ; »` or after `«`.
4. **While it streams**: a `█` in `primary` after the last word. Not blinking.
5. **Who answered**, when it was not the model picked: `↪ answered by claude-haiku-5-5 · auto`, or `↪ done without a model`, in `#7fbf9a`. On the same row, right-aligned, the button `Ask the big model` (when the Island would show it).
6. **Chips** for tools that have no row (the Island's rule: not in `SCREEN_TOOLS`): `onSecondaryContainer` on `secondaryContainer`, one space of padding each side.
7. `! Interrupted` in `error` when the reply was cut (the Island's `⚠ Interrupted`, without the emoji-like sign).

Empty conversation: `> BEEP!` then `Write to me below.`

Scrolling inside the panel: `PgUp` / `PgDn`. While you are not at the end, new text does not move what you read; the bottom edge shows `▼ 12 new lines · End`. `End` goes back to the end and follows again. Sending a message always goes to the end.

### 4.3 Tool cards

Every action BMO takes is a card. The internal `[BMO did: …]` line is never shown: the panel draws `Message.did`, `tools` and `cmds` as cards, and any line of a reply that matches `^\[BMO did: .*\]$` is dropped, also while it streams (a line that starts with `[BMO` is held back until it is known not to match).

**Folded: one row.**

```
▸ $ git status --short                                                    ✓ 0.1 s
▸ read README.md                                                               ✓
▸ write README.md                                             ✓ allowed · +1 −1
▸ bmo_act  backflip                                                            ✓
```

- `▸` / `▾` in `#7fbf9a` (in `primary` when the card has the keyboard).
- The label in `#ffcf7a`, with the Island's prefixes: `$ ` for a shell command, `read `, `write `; an access category in its own words; another tool as its name in `onSurface` and its main argument in `#7fbf9a`. First line only, cut with `…`.
- The state, right-aligned:

| State (`Cmd`) | Text | Colour |
|---|---|---|
| `running` | `running…` | `secondary` |
| `ask` | `waiting` | `#ffcf7a` |
| `done`, exit 0 | `✓`, then `allowed` when a card was answered, the time when it took over 0.1 s | `secondary`, details in `#9aa5a0` |
| `done`, exit n | `✗ exit n` | `error` |
| `done`, `failed` | `✗ failed`, the reason on the next row | `error` |
| `fixed` | `fixed by BMO` | `#9aa5a0` |
| `denied` | `denied` | `#9aa5a0` |
| `auto` | `auto` before the state | `#9aa5a0` |

**Open: a rounded box**, its label and state in the top edge.

- **Output** (shell): the lines in `#cfe9da`. At most 12 rows: the first 2 and the last 9, with `⋯ 38 lines hidden · Ctrl+O shows the whole output` between. A command that still runs after 1 s opens on its last 3 lines, live, in a box of fixed height (3 rows), so nothing under it moves; a quicker one stays on its row (`running…`) and never opens, so a fast command does not make the panel jump.
- **Diff** (write): old line number, sign, text. Removed: `#ffb4ab` on `#4a2323`. Added: `#b9f5cf` on `#1d3a2b`. Context: `#cfe9da`, numbers in `#9aa5a0`. Two lines of context around each change, at most 16 rows, then `⋯ 3 more changes`. The background runs the full inner width of the card. `+n −m` in the top edge.
- **Why** (when the daemon gives one): one line in `secondary` under the top edge.
- A long line is cut with `…`, never wrapped (output and diffs are scanned, not read; `Ctrl+O` shows everything).

Folding rules: a card is folded when it ends, open while it runs for over 1 s, open when it failed. `Tab` on an empty field walks the cards and buttons of the panel (the one with the keyboard has its border in `primary` and its hints in its bottom edge), `Enter` folds or unfolds, `c` copies the command or the output (OSC 52), `x` stops a running shell command, `Esc` gives the keyboard back to the field. `Ctrl+O` unfolds or folds every card of the exchange at once, whole output included.

### 4.4 Permission card

Mockups `ask`, `medium`, `narrow-ask`. It is an open card with its border in `primary`, title `BMO asks · <what>`, state `waiting`.

1. `admin` tag (dark text on `#ffcf7a`) and `the system asks your password, never BMO`, only for an admin command. No lock emoji.
2. Why, in `secondary`, in the reply's language.
3. The exact thing: the command (`$ ` in yellow, the command in `#e8fff0`, wrapped anywhere, never cut) or the diff of the write.
4. The buttons, each with its key: `Deny Esc` (on `surfaceContainer`), `Allow Enter` (`onPrimary` on `primary`, bold), `Always allow "<rule>" a` (on `secondaryContainer`) when the daemon offers a rule. `›` marks the button `Enter` would press.
5. With a rule, the Island's sentence: `Always allow runs every "<rule>" command without asking. Settings › Permissions lists them.`

Behaviour:

- The card takes the keyboard. The input bar's border goes back to `outlineVariant`, its placeholder reads `Enter to allow, Esc to deny`, its bottom edge lists `y allow · n deny · a always · ←→ choose`. A draft in the field is kept and comes back after.
- Keys: `y` allow, `n` or `Esc` deny, `a` always, `←` `→` move `›`, `Enter` presses it. Keys typed in the first 400 ms after the card appears are ignored, so a sentence being typed cannot answer it.
- **An admin command has no default**: `Enter` does nothing, `y` is needed (mockup `medium`). Open question 3.
- A command over 12 rows scrolls inside the card (`PgDn`), with `▼ more` at its bottom right until its end has been in sight.
- Several cards: one at a time, `1/2` in the top edge.
- Answered in the Island meanwhile: the card folds to its row, `answered in the Island`.
- After the answer the card folds to its row (`✓ allowed`, `denied`) and the reply goes on.
- BMO stops dancing and the thinking dots stop: nothing moves while a decision is read. The status bar's mode reads `waiting for you` in yellow.

### 4.5 Error card

Mockup `error`. An open card with its border and title in `error`: `✗ <what failed>`, the time on the right. Body in the terminal's foreground: what happened, what was not done, the way out. Buttons when there is one: `Open settings Enter` (when the daemon says `fix: settings`), `Dismiss Esc`. The field keeps the keyboard unless a button is reached with `Tab`; `↑` recalls the message. The status bar's dot turns `error`.

Small notices that are not errors (a setting changed, `A new conversation starts with the next message.`) are one row in `#9aa5a0` in the panel.

### 4.6 Input bar

A rounded box over the full width. Border in `primary` when it has the keyboard, `outlineVariant` when a card or a menu has it.

- **Text row(s)**: `› ` in `primary`, then the text. The real terminal cursor sits in the field (so it blinks or not as the user's terminal is set). Placeholder in `#9aa5a0`: `Write to BMO…`, `A new conversation: write to BMO…`, `BMO is waking up…`, `BMO answers… type the next message, Esc stops him`, `Enter to allow, Esc to deny`.
- **Top edge, left**: what is attached, as chips: `Image #1`, `@daemon/src/term/chat.ts`, `Pasted text #1 +42 lines`. `Backspace` at the start of the field removes the last one.
- **Bottom edge, left**: the keys that matter now (`/ commands · @ file · ↑ history · Ctrl+R search`; with several lines `Shift+Enter new line · Ctrl+V paste image · @ file`; with a menu open, the menu's keys).
- **Bottom edge, right**: `Fast` (bold `primary` when on, `#9aa5a0` when off), the model's name and `▾` in `onSurface`, then `Enter send` or, while he answers, `Esc stop`. This is the Island's tools row, folded into the border to save a row.

Rich input:

| Need | Design |
|---|---|
| Several lines | `Shift+Enter` where the terminal reports it (kitty keyboard protocol, `modifyOtherKeys`), and everywhere `Alt+Enter`, `Ctrl+J`, or `\` then `Enter`. A pasted text keeps its line breaks. |
| History | `↑` on the first line, `↓` on the last: your older and newer messages (`asked()` of `exchanges.mjs`: the terminal's and the Island's, each once). The draft is kept at the bottom of the list. |
| Search | `Ctrl+R` (section 4.7). |
| Paste a picture | `Ctrl+V` with a picture in the clipboard (`wl-paste`, as the Island's composer does) or a pasted path to a picture file: it is attached and shows as `Image #n`. |
| Paste a lot of text | Over 10 lines it folds to a `Pasted text #n +k lines` chip; the text is sent whole. |
| Cite a file | `@` opens the file menu (section 4.7); the path stays in the text, in `secondary`, and as a chip. |
| Edit | The usual line keys (section 6). |

### 4.7 Menus

All menus are the same sheet (mockups `slash`, `history`, `model`): a rounded box in `primary` over the bottom of the panel, with the panel's left and right edges, its bottom edge on the panel's bottom edge. It covers reply text for as long as it is open and never covers BMO. Title in the top edge left, a count or a note right. The row under the keys has `›` and a `secondaryContainer` background over the full inner width. At most 10 rows, then `▼ n more`. It opens and closes at once, with no animation. The field keeps the text cursor; the menu's keys are in the input bar's bottom edge.

- **Commands**: `/` as the first character. Filters on every letter (prefix, as `menuOf`). `Enter` runs, `Tab` writes the command in the field, `Esc` closes it until the text changes. A `/word` no command has: `No commands match "/word"`, and `Enter` sends nothing. A command with choices opens them as a second level in the same sheet (`/lang `, `/voice `, `/act `, `/fall `, `/poke `), the one in use checked with `✓`.

  | Command | Does | From |
  |---|---|---|
  | `/new` | Start a new conversation | Island |
  | `/model` | Pick the model BMO thinks with | Island |
  | `/lang` | Reply and dictation languages | Island |
  | `/voice` | When BMO speaks aloud | Island |
  | `/act` | A move: backflip, wave, skate, rizz, hey… | terminal today |
  | `/dance` | Dance to the music, or stop | terminal today |
  | `/stop` | Stop the reply | terminal today |
  | `/settings` | BMO's settings, in his window | Island |
  | `/fast` | Fast on or off | new (the Island's button) |
  | `/fall`, `/swap`, `/poke` | What a click or a pull does in the Island | terminal today |
  | `/help` | Keys and commands, as a sheet | terminal today |
  | `/exit` | Leave; the conversation stays here | new |
  | `/clear` | Erase the whole history; last, in `error`; asks `y/N` first | Island |

- **Model** (`/model` or `Alt+P`): the pinned models grouped by provider (`models.mjs` `groups`), a provider that is not ready says `· not set up` in yellow, each row the name in bold and its facts right-aligned (`facts()`: context, price or `free`), `no tools` as a yellow tag, `✓` on the one in use. Typing filters. Last row after a rule: `More models and providers…`, which opens BMO's settings.
- **History** (`Ctrl+R`): the field becomes `search <text>`, its top edge reads `History`. The sheet lists the matching messages, newest at the bottom, the match in bold yellow, the date right-aligned. `Ctrl+R` again or `↑` goes to an older one, `Enter` sends it, `Tab` puts it in the field to edit, `Esc` gives the draft back.
- **Files** (`@`): paths under the current folder, filtered by what follows `@` (every part typed must start a part of the path), folders first. `Tab` or `Enter` writes the path, `Esc` leaves the `@` as text.

### 4.8 Status bar

One row, no border. Left: the numbers of the exchange in the panel (`statSegments`). Right: where and how BMO works.

```
 ● 78 tok/s · 29.3k / 224 tokens · $0.001 · ━━━━━ 3% context     ~/…/plugins/heyBMO · reads auto · voice off · FR
```

| Segment | Content | Notes |
|---|---|---|
| Dot | `●` `primary` idle, `•` yellow while he works or waits for you, `●` `error` after an error | Never the only sign: the state is also in words (panel, mode). |
| Speed | `78 tok/s` | Of this reply; `—` before the first token. Live while it streams (2 updates a second). |
| Tokens | `29.3k / 224 tokens` | Read / written; `~` before a guessed number. |
| Cost | `$0.001` | The conversation's; absent for a model with no known price. |
| Context | `━━━━━ 3% context` | The Island's ring as a 5-cell meter (`primary` over `#33443b`). Yellow from 80 %, `error` from 95 %. |
| Folder | `~/…/plugins/heyBMO` | Where `bmo` was started; the middle cut first. Open question 4. |
| Mode | `asks always` / `reads auto` / `all auto` | The approvals level (`ask`, `readonly`, `all` of `shared/trust.ts`). `all auto` in yellow. `waiting for you` in yellow while a card waits. |
| Voice | `voice off` / `voice dictation` / `voice always` | `error` colour and `voice missing` when Piper is not installed. |
| Language | `FR` / `EN` / `AUTO` | The reply language, bold. |

Values in the terminal's foreground, units and separators (` · `) in `#9aa5a0`. Numbers keep a fixed width (`tok/s` padded to 3 digits) so a changing number does not push its neighbours. The model is not here: it is on the input bar's edge, right above.

When the row is too short, segments go in this order: folder → voice → the word `tokens` → `context` becomes `ctx` → cost → tokens → speed. The dot, the context, the mode and the language always stay.

### 4.9 The committed exchange and the exit

Mockups `exit`, `narrow-exit`. What an exchange leaves in the scrollback:

```
 11:38  > oui, corrige la faute et lance les tests
        read README.md  ✓
        write README.md  ✓ allowed · +1 −1
        $ npm test  ✓ allowed · exit 0 · 12.4 s
        C'est corrigé : « dépendances » s'écrit comme il faut dans le README.md, et les 214 tests
        passent. Rien d'autre n'a été touché.
```

- A gutter of 8 columns: the time in `#7fbf9a` on the first row.
- Your words **as you wrote them** (not in capitals), bold teal, whole, wrapped.
- Each card on one row with its outcome; a failed one keeps its reason and its last 5 lines of output. No boxes.
- The reply, wrapped to the terminal's width at that moment, markdown drawn as in the panel.
- `↪ answered by …` when the Island would show it. One blank row after.
- No trailing spaces and no cursor moves in what is written: it is ordinary output.

On exit (`Ctrl+D` on an empty field, `/exit`, `Ctrl+C` twice): BMO waves for 0.8 s, the block is erased, the last exchange is committed, then one row:

```
 BMO · 3 exchanges · $0.031 · the conversation goes on in the Island, or with bmo
```

and the shell's prompt. A reply still streaming at exit keeps running in the daemon (as today); the row then says `BMO still answers: see the Island, or bmo`.

### 4.10 One question: `bmo "question"`

Mockup `oneshot`. The same block without the input bar: stage, then a status row with the speed, who answers, and `Ctrl+C stops him`. A card is answered with `y` / `n` / `a`. At the end a move that came with the last words finishes (at most 3 s, as today), the block is erased, the exchange is committed, the exit code is 0, 1 on an error, 130 on `Ctrl+C`. Layout by the same breakpoints.

### 4.11 Plain text

Mockup `plain`. When `--plain` is given, with `NO_COLOR` set, `TERM=dumb`, stdin or stdout not a TTY, a locale that is not UTF-8, or a terminal under 40 × 10. No colour, no drawing, no cursor moves, ASCII only apart from the reply's own text:

- `> `: the prompt and your message.
- `- <tool>: ok` / `- <tool>: FAILED, <reason>`: a card.
- `BMO asks: <what>`, the command or the diff indented by 2, then `Allow? [y/N]` (or `[y/N/a = always "<rule>"]`). Here the default stays **No**: there is no card to look at.
- `(answered by …)` after a reply when the Island would show it.
- `/help` lists the commands; `Ctrl+D` leaves.

## 5. Colours

The Island's own, from `qml/common/M3E.qml` (the `bmo` roles), the chat's fixed colours (`CommandRow.qml`, `AskCard.qml`, `ReplyScreen.qml`) and his body (`qml/face/ink.mjs`). The user's DMS theme roles (`M3E.color.*`) are not used: a terminal cannot read them.

| Terminal role | Hex | Source token | xterm 256 | Contrast on #101314 | Used for |
|---|---|---|---|---|---|
| text | terminal default | — | default | the user's | replies, values, typed text |
| accent | `#6fc596` | `M3E.bmo.primary` | 78 | 9.0 | border with the keyboard, `›`, stream cursor, meter, idle dot |
| on-accent | `#10241a` | `M3E.bmo.onPrimary` | 16 | — | text on the Allow button (7.8 on accent) |
| key | `#9fe3bb` | `M3E.bmo.secondary` | 151 | 12.6 | key names, why, `✓`, `code`, `running…` |
| title | `#b9f5cf` | `M3E.bmo.onSurface` / `onSecondaryContainer` | 158 | 15.1 | titles, tool names, chip text, model name |
| chip | `#2c5240` | `M3E.bmo.secondaryContainer` | 23 | — | chip and tonal button background, chosen menu row (title on it: 7.1; key on it: 5.9) |
| button | `#21322a` | `M3E.bmo.surfaceContainer` | 22 | — | the Deny / Dismiss button (title on it: 11.0) |
| line | `#5e8f74` | `M3E.bmo.outlineVariant` | 66 | 5.0 | panel, card and input borders at rest, rules |
| quiet | `#7fbf9a` | chat literal (`ReplyScreen` "answered by", `CommandRow` why) | 108 | 8.7 | `↪ answered by`, `▸`, times, menu notes |
| command | `#ffcf7a` | chat literal (`CommandRow` command) | 222 | 12.8 | commands, `waiting`, `admin`, `no tools`, busy dot, match in search |
| output | `#cfe9da` | chat literal (`CommandRow` output) | 188 | 14.5 | command output, diff context, code blocks |
| ask | `#e8fff0` | chat literal (`AskCard` detail) | 195 | 17.8 | the command in a permission card |
| error | `#ff8a80` | `M3E.bmo.error` | 210 | 8.2 | errors, `✗`, `/clear` |
| dim | `#9aa5a0` | chat literal (`CommandRow.fixedGrey`) | 247 | 7.3 | units, separators, placeholders, hints' words |
| you | `#7fdcc2` | `ink.mjs` `C.top` | 115 | 11.5 | your line, the name `BMO` |
| off | `#33443b` | new (`outlineVariant` darkened) | 59 | 1.8 | the meter's empty part, an unlit thinking dot (decoration only) |
| diff + | `#b9f5cf` on `#1d3a2b` | new (`onSecondaryContainer` on a darker `secondaryContainer`) | 158 on 22 | 10.1 | added lines |
| diff − | `#ffb4ab` on `#4a2323` | new (M3 error tones) | 217 on 52 | 7.9 | removed lines |
| BMO | his frames | `frames.ts` / `cells.ts` | nearest, as today | — | his drawing; S face: `C.top`, `C.front`, `C.side`, `C.screen` `#d3f6d8`, `C.ink` `#1c1c1c`, `C.mouth` |

Rules:

- **24-bit** when `COLORTERM` says `truecolor` or `24bit`, else **256** with the nearest xterm colour (`cells.ts` `xterm()`, column above; mockup `narrow-256`). `secondaryContainer` and `surfaceContainer` both land near 22/23 in 256 colours, so there the Deny button is told from the others by its position and its key, not its shade.
- Explicit colours instead of SGR 2 (faint): faint is drawn too differently from one terminal to the next.
- Bold for: your line, titles, the button under `Enter`, the language. No italic, no underline except links, no blink, no reverse video except the cursor.
- Backgrounds are painted only for: chips and buttons, the chosen menu row, diff lines, the `admin` and `no tools` tags. Everything else lets the terminal's background through.
- The three "new" rows are the only colours without a token; if the Island gets diffs they should become tokens in `M3E.bmo`.

## 6. Keymap

Field (nothing else has the keyboard):

| Key | Does |
|---|---|
| `Enter` | Send. While he answers: nothing is sent, the draft stays (open question 9). |
| `Shift+Enter`, `Alt+Enter`, `Ctrl+J`, `\` `Enter` | New line |
| `↑` / `↓` | Move in the text; on the first / last line: older / newer message |
| `←` / `→` on an empty field | Older / newer exchange in the panel (the Island's keys) |
| `Ctrl+R` | Search your messages |
| `/` at the start | Commands menu |
| `@` | Files menu |
| `Alt+P` | Model menu |
| `Tab` on an empty field | Keyboard to the panel's cards and buttons |
| `Shift+Tab` | Mode: `asks always` ↔ `reads auto` (open question 8) |
| `Ctrl+O` | Unfold / fold every card of the exchange |
| `PgUp` / `PgDn`, `End` | Scroll the panel; back to its end |
| `Ctrl+V` | Paste; a picture is attached |
| `Ctrl+A` `Ctrl+E` `Ctrl+W` `Ctrl+U` `Ctrl+K` `Alt+B` `Alt+F` `Ctrl+←` `Ctrl+→` `Home` `End` | The usual line editing (`End` scrolls the panel only when the field is empty) |
| `Esc` | Closes a menu; else denies a card; else stops the reply; else, twice within 1 s, empties the field. Never leaves. |
| `Ctrl+C` | Stops the reply; else empties the field; else shows `Ctrl+C again to leave` for 2 s, and leaves on the second |
| `Ctrl+D` on an empty field | Leave (he waves) |
| `Ctrl+L` | Redraw the block |

Menu open: `↑` `↓` (also `Ctrl+P` `Ctrl+N`) move, `Enter` runs or picks, `Tab` writes the row in the field, `Esc` closes, typing filters.

Card with the keyboard: `y` allow, `n` / `Esc` deny, `a` always, `←` `→` choose, `Enter` press (not for admin), `PgDn` read on.

Panel focus (after `Tab`): `Tab` / `Shift+Tab` next / previous card or button, `Enter` fold, unfold or press, `c` copy, `x` stop a running command, `Esc` back to the field.

Changed from today: `Esc` no longer quits (it interrupts, as asked); `Ctrl+C` on an idle, empty field asks once before leaving.

## 7. Motion

### 7.1 Rates and budget

| What | Rate | Notes |
|---|---|---|
| BMO, L and M | 12 frames a second (`FPS` of `frames.ts`, the clips as drawn today) | Only the cells that changed are written (`paint`); an identical frame writes nothing. |
| BMO, S face | 6 Hz while he talks, one blink (2 frames) about every 4 s, else still | |
| Reply text | New words as they come, painted at most 20 times a second | Only the changed rows. |
| Thinking dots (`•••`, one more lit each step) | 3 steps a second | |
| Seconds counter (`thinking… 3 s`) | 1 a second | |
| Speed in the status bar | 2 a second | |
| Everything else | Only when its content changes | |

Targets, to measure on the Framework 13 and the desktop before shipping: at rest 0 % (no timer runs); idle with BMO breathing ≤ 1 % of one core (today's figure for the 28 × 20 sprite); a reply streaming while he dances ≤ 3 %; one frame ≤ 4 KB written on average, the worst case (a flip, every cell of L changing) about 25 KB. M has 44 % fewer cells than L. A frame is one `write` inside synchronized output, so no tearing.

At rest: after 60 s with no key and no event the timer stops on a still frame; the next key or event starts it again. The seconds counter and the dots run only while he thinks.

### 7.2 What moves

BMO, in his own column. The stream cursor and the words arriving after it. The thinking dots and the seconds. The speed. A running command's last 3 lines, inside a box that does not change size.

### 7.3 What stays still

- Text already written in the panel. It moves only by whole rows, when the panel is full and you are following its end; never when you scrolled up.
- The input bar and the status bar: same rows for the whole session (the input bar grows only when you add a line).
- The status bar's segments: fixed widths, a number changing does not shift the others.
- Cards: a card changes height only at three moments: when it has run for 1 s (1 → 5 rows), when it ends (folds to 1 row), when you fold or unfold it. Never on a timer.
- Line wraps: a line once wrapped is not re-wrapped while the reply streams. A table or a chart is drawn when its block is complete; until then its raw lines show, and they are replaced once.
- Menus, cards and errors appear and disappear at once: no slide, no fade, no typing effect on anything but the reply.
- **While a permission card waits, nothing animates**: BMO stands still, the dots stop.
- No blinking anywhere (the terminal's own cursor follows the user's terminal settings).

## 8. Accessibility

- **Contrast**: every text colour is ≥ 7:1 on a dark background of `#101314` and ≥ 6.5:1 on `#1e1e2e` (table in section 5), borders ≥ 4.4:1. Text on painted backgrounds: 7.1 (chips), 7.8 (Allow), 11.0 (Deny), 10.1 / 7.9 (diff), 5.9 (key hints on chips). Replies use the terminal's own colours, so the user's contrast settings apply to what is read most.
- **Light terminals**: the palette above is for dark backgrounds; `#b9f5cf` on white is unreadable. Design: ask the terminal for its background (OSC 11) at start; when it is light, use the dark half of the same roles (accent `#1f6b47`, key `#2c5240`, title `#10241a`, line `#5e8f74`, quiet `#3f7a5b`, command `#8a5a00`, error `#b3261e`, dim `#5c6661`, you `#1f7a66`, chip `#b9f5cf` with `#10241a` text). No answer to OSC 11: dark. Open question 7.
- **Colour is never the only sign**: outcomes have a glyph and a word (`✓ allowed`, `✗ failed`, `denied`), diffs have `+` / `−` and line numbers, the chosen row has `›`, the default button has `›`, the mode is written out, an admin command says `admin`.
- **Plain mode** (section 4.11) is the path for screen readers, logs, pipes and `NO_COLOR`: linear text, nothing redrawn, questions as `[y/N]` lines.
- **Keyboard only**: everything is reachable without a mouse; no mouse capture, so the terminal's own selection, copy and right-click menu keep working.
- **Motion**: nothing moves while a decision is read; nothing blinks; BMO can be told to stand still (`--still` or `BMO_STILL=1`: state faces only, no loop). Open question 12.
- **Characters**: only single-width, non-emoji characters every monospace font with box drawing has: `╭ ╮ ╰ ╯ ─ │ ━ ▀ ▄ █ › • · … ✓ ✗ ▸ ▾ ▼ ↪ ↑ ↓ ← → ⋯ −`. No Nerd Font icons, no ligatures. Width is counted with a width table (today's `wrap` counts one column a character: CJK and emoji in a reply must count 2).
- **Language**: BMO's words follow the reply language; labels are English, as in the Island. French typography is respected when wrapping (section 4.2).

## 9. What the design needs that is not there today

For whoever builds it; none of this is decided here.

- Cards need `Message.did`, `tools` and `cmds` from `history` (the terminal reads only `text` today) and the live `cmd` / `out` events. The `[BMO did: …]` text comes from `action-log.ts` (`withActions`, and `providers/ai-sdk.ts` joins it to what the brain said): find where it reaches a client's `text` and stop it there; the filter of section 4.3 stays as a second guard.
- A write card needs the old and the new text (or a unified diff) in the `ask` and `cmd` events to draw the diff.
- Durations (`0.1 s`, `12.4 s`) are measured by the terminal between a command's `running` and `done`; live speed is counted from the `delta`s until `done` brings the real `Stats`.
- `@file` and pasted pictures: `say` carries `images` today; a cited file is its path in the text, read by BMO through `read_file` and its approvals.
- `Open settings`, `/settings` and `More models and providers…` open his window's settings page (an IPC call to the Island).
- A sad clip for errors (`MOODS` has happy, surprised, tired, content, wink), and the M size (a second `SCALE` in `frames.ts`) and the S faces (hand-drawn here, after `qml/mini/pixel.mjs`).
- The folder in the status bar is the shell's. Whether BMO's commands run there is open question 4.

## 10. Not wanted

- No emoji, anywhere. The Island's `🔒` becomes the `admin` tag, `⚡` becomes words, `⚠` becomes `!`.
- No sounds: no bell (`BEL`), no UI sound. BMO's spoken voice stays what `/voice` says (off by default here: it is shown in the status bar).
- No `[BMO did: …]` line, and no other internal text (raw JSON of a tool call, `<say>` blocks, session ids).
- No takeover of the terminal that loses the conversation at exit.
- No mouse capture by default.
- No blinking, no marquee, no spinner made of braille or emoji, no typing effect on menus or cards, no bouncing or sliding panels.
- No full-screen repaint per frame; no flicker.
- No layout that jumps while a reply streams; no card that opens or closes by itself while it is read.
- No painted background behind the conversation; no gradient, no rainbow, no big ASCII-art logo, no fake window chrome.
- No BMO larger than 28 × 20 cells; no text, menu or card drawn over him.
- No font requirement beyond box drawing and half blocks.
- No silent permission: nothing runs before the card is answered; an admin command is never one `Enter` away.
- No English-only assumption in wrapping or widths.

## 11. Open questions

To decide before building (each has the default the mockups show):

1. **Live block or full screen?** Mocked: a live block at the bottom, older exchanges as real scrollback text (as Claude Code). Alternative: a full-screen app (alternate screen) with the whole conversation scrolling in the right panel, the text printed once at exit. Full screen is simpler to keep stable on resize and looks more like the Island, but the terminal's own scroll, search and selection do not work on the conversation while it runs.
2. **BMO's size on a wide terminal.** Mocked: 28 × 20 cells from 120 columns (a quarter of the width, 20 of 36 rows), 21 × 15 from 100. If 28 × 20 is "too big", M everywhere is one line in the breakpoints (see `sprites` for both).
3. **`Enter` on a permission card.** Mocked: `Enter` = Allow (the Island, Claude Code) with a 400 ms guard, except admin commands, which need `y`. Today's terminal: `Enter` = No.
4. **Whose conversation, which folder?** Today `bmo` is the Island's one conversation and the daemon's commands do not run in the shell's folder. For a Claude-Code-like use: should commands and `@file` start from the folder `bmo` was launched in, and should a terminal session be its own conversation (per folder) or stay the Island's? The status bar shows the folder either way.
5. **Mouse.** Mocked: none, so the terminal's selection keeps working. Wanted as an option (click a card to unfold, wheel to scroll the panel)?
6. **Dictation.** The Island's mic is not in the mockups: a terminal does not see a key held down (hold Space). A toggle key (`Ctrl+Space` starts, again stops) with a level meter in the input bar, or no dictation in the terminal?

Can wait (a default is in the mockups):

7. Light terminals: the light palette of section 8 in the first version, or dark only at first?
8. `Shift+Tab`: only `asks always` ↔ `reads auto` (mocked), or also `all auto` (after a confirmation)?
9. Typing while he answers: mocked as a draft that `Enter` does not send. Queue it and send it when he is done, as Claude Code does?
10. The Island's `/look` and `/dico` are left out (nothing to show here); `/settings` opens his window. Right?
11. Your line: capitals in the panel (the Island's screen), as typed in the scrollback. Or as typed in both?
12. A "stand still" switch for BMO (`--still` / `BMO_STILL=1`): wanted?
13. Errors: a new sad clip, or reuse `tired`?
