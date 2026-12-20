# Accessibility findings

Written in M3-T08 with the `accessibility-review` checklist (WCAG 2.1 AA), for the solo client as it stands at the end of M3. M10-T05 (accessibility audit and fixes) starts from this file.

**What was and was not checked.** Checked: the markup, roles, names and key handling in jsdom tests; the compiled CSS of the production build (the skip link's classes); the contrast of the colors, computed (`tokens.test.ts`, `glyphContrast.test.ts`). In M3-T11 (2026-11-29 and 2026-11-30) the developer also played the three difficulties by hand in a real browser (Brave 1.100.58 on Windows 11, 2560 x 1440 screen) and listened once with NVDA (probably in Brave, the developer is not certain; its mode was not noticed); the developer is not fluent in NVDA, so that is a first impression and not an expert review. **Not checked by anyone yet:** JAWS, VoiceOver, TalkBack, zoom to 200% and 400%, forced-colors mode, and a touch device. A "Pass" below is a pass on paper unless it says it was seen or heard.

## Accessibility Audit: solo client (menu, play, result)

**Standard:** WCAG 2.1 AA | **Date:** 2026-11-27

### Summary

**Open issues:** 13 for the solo client, six more for the ghost race (G1 to G6, M4-T05), one for the exploded-mine marker (E1, M4-T12) and seven for the online race (L1 to L7, M5-T07 and M5-T08; see the last sections) | **Critical:** 0 | **Major:** 2 | **Minor:** 12 (M3-T11 added four, O6, O7, U3 and U4; see "Results of M3-T11" at the end)

Decided and done in M3-T08: the board is a named `application` (it was a focusable `img`); the keyboard ring shows on keyboard focus; cursor moves, reveals, flags and the end of a game go to a live region; a skip link exists; `R` and `Shift+R` work only inside the game region (developer decision of 2026-11-27, option A of the three that M3-T06 listed).

### Findings

#### Perceivable

| # | Issue | WCAG | Severity | Recommendation |
|---|-------|------|----------|----------------|
| P1 | The finished board (`role="img"`) is named with the outcome and size but does not describe the position (which cells are open, where the mines were). | 1.1.1 Non-text content | 🟢 Minor | Acceptable for now: the result list says the time, 3BV and cells cleared. M10-T05 may add a text summary of the final board if players ask for it. |
| P2 | In the dark theme an opened area is only a step lighter than the page background. The cell/background ratio is not a WCAG-required pair, but the board edge is hard to see at low vision. | 1.4.11 Non-text contrast | 🟢 Minor | **Seen in M3-T11:** the board's edge is visible and hidden and opened cells can be told apart in both themes, but the colors are close and the developer would prefer more contrast. Stays open; a thin border around the board (M10-T01) is the likely fix. Not tried with low vision. |
| P3 | The board's size on a phone or at 400% zoom was never seen: below 16 CSS pixels a cell the wrapper scrolls sideways. A two-dimensional graphic is exempt from reflow (1.4.10), but the keyboard cursor must stay in view when the wrapper scrolls. | 1.4.10 Reflow | 🟢 Minor | Check in a browser at 400% zoom; scroll the cursor cell into view if it leaves the box (M10-T04/T05). |

#### Operable

| # | Issue | WCAG | Severity | Recommendation |
|---|-------|------|----------|----------------|
| O1 | **Closed in M3-T08, completed in M3-T12.** `R` and `Shift+R` were heard on the whole page (single printable character shortcut). They are now heard only while the focus is inside the game region (the board, the buttons, the heading and, since M3-T12, any text or image of the play and result screens). | 2.1.4 Character key shortcuts (A) | ✅ was 🟡 Major | Done. M3-T08 left a gap (review I4): a click on text, the HUD or the finished board (a non-focusable `img`) sent the focus to `body`, so `R` stopped working while the hint said to press it. The region now has `tabindex="-1"`, so such a click focuses the region (no window listener, so 2.1.4 still holds; not a tab stop; its outline is off because it is not a control). Seen in Chromium 158, before (focus left on `body`) and after (focus on the region, `R` works); see `e2e/smoke.spec.ts`. Cost that remains, taken knowingly: with the focus on the header, the theme button or the page background `R` does nothing, and the hint says it works "while the focus is in the game". Not tried with a screen reader. |
| O2 | Cells are 16 to 40 CSS pixels. A mouse or touch target under 24 px fails WCAG 2.2 SC 2.5.8 (AA in 2.2, not in 2.1) and is far under the 44 px of 2.5.5 (AAA). Keyboard play has no such limit. | 2.5.5 / 2.5.8 Target size | 🟡 Major (for touch) | Belongs to M10-T04 (touch controls, ADR-015): larger minimum cell on touch devices, long-press to flag. The controller listens to mouse events only today. |
| O3 | A held key repeats cursor moves but not actions. There is no way to move to the start or end of a row (Home/End) or by pages, so crossing the expert board takes up to 29 presses. | 2.1.1 Keyboard | 🟢 Minor | Not required by the criterion (all functions are reachable). Consider Home, End, PageUp, PageDown in M10-T05. |
| O4 | Focus order on the play screen: skip link, theme button, (move-limit alert button), board, "Change difficulty". Logical. After `R` the board takes the focus again; after a game ends the result heading does. | 2.4.3 Focus order | ✅ Pass (on paper) | M3-T11: Tab was tried, but the order was not written down, so this stays "on paper". |
| O5 | The focus indicator on the board is the cursor ring, drawn on the canvas, shown on keyboard focus (`:focus-visible`) and after the first key when the focus came from the mouse. Buttons and the skip link use the global `:focus-visible` outline. | 2.4.7 Focus visible | ✅ Pass (seen in M3-T11, with a side effect: O6) | The cell ring appears when Tab reaches the board and does not appear after a mouse click until a key is pressed, as designed. Its contrast (3:1) is computed, not measured on screen. |
| O6 | **Found in M3-T11.** A second focus indicator that nobody designed: when the board has keyboard focus (after Tab, or after `R`) a whole-board frame appears as well as the cell ring, and it shows on the left and right sides only. Cause, from reading the code and not yet looked at in the inspector: the global `:focus-visible { outline: 2px solid accent; outline-offset: 2px }` in `app.css` also matches the canvas, and its wrapper has `overflow-x-auto`, which clips the outline above and below. | 2.4.7 Focus visible | 🟢 Minor | Needs a decision: keep a whole-board frame (inset so it is not clipped) or switch it off for the canvas and rely on the cell ring, as O5 says. Proposed task. |
| O7 | **Found in M3-T11.** `R` works from some blank areas and not from others, and nothing shows where the game region ends. Observed: during play the space above and below the board starts a new board and the space left and right does nothing; on the result screen only the space above works. The region is a `section` as wide as `main` and as high as its content, so blank areas outside it leave the focus on `body`. It is the cost that option A (WCAG 2.1.4) already named, now seen. | 2.1.4 Character key shortcuts | 🟢 Minor | Decide whether the region should fill the main area or whether the hint is enough. Proposed task. Not a WCAG failure: the shortcut stays scoped to a component that has the focus. |

#### Understandable

| # | Issue | WCAG | Severity | Recommendation |
|---|-------|------|----------|----------------|
| U1 | Focus never changes the page: a keyboard focus only draws the ring and says nothing at start-up (so "New game: ..." is not overwritten). | 3.2.1 On focus | ✅ Pass | None. |
| U2 | The key help (arrows, Space, F, C/Enter, R, Shift+R) is the board's `aria-describedby`, so a screen reader reads it on every focus of the board, which is also after each restart. It may be too long to hear repeatedly. | 3.3.2 Labels or instructions | 🟢 Minor | **Heard in M3-T11 (NVDA):** the key help is read when the board takes the focus. Whether it is too long was not judged, so the finding stays open. If tiring, shorten it to "Arrow keys, Space, F, C. Help: H" and move the full text behind a key. |
| U3 | **Found in M3-T11.** In the "Your records" table NVDA skips the dash that stands for a number that does not exist yet, so the cell sounds empty. | 1.3.1 Info and relationships | 🟢 Minor | Add a visually hidden "none yet" and keep the dash visible. Proposed task. |
| U4 | **Found in M3-T11 (copy, from the developer).** Two labels a first-time player may misread. "Mines left" is the number of mines minus the flags placed, so it is not the count of mines still hidden and it can go negative. "3BV" is shown without an explanation; it is a property of the board (the clicks a perfect player needs), so it is the same for mouse and keyboard play. | 3.3.2 Labels or instructions | 🟢 Minor | Choose the wording (for example "Flags left", or a hint on 3BV) with `/ux-copy`. "Mines left" is the classic Minesweeper term, so this is a choice and not a bug. Proposed task. |

#### Robust

| # | Issue | WCAG | Severity | Recommendation |
|---|-------|------|----------|----------------|
| R1 | The play board is `role="application"` named "Minesweeper board, 9 by 9". `application` makes most screen readers pass keys to the page, which the board needs, and hides the canvas's lack of structure. A real grid of buttons would give per-cell semantics but costs the Canvas renderer (ADR-005). | 4.1.2 Name, role, value | 🟡 Major (partly tried) | **Tried in M3-T11 with NVDA:** arrow keys, Space and F reached the page and were spoken, which is what `application` is for. Not written down: whether the role was announced, and NVDA's mode. Stays open until it is tried again with both written down, and with JAWS or VoiceOver. Try NVDA+Firefox/Chrome, JAWS, VoiceOver. If `application` is poorly supported, add `aria-roledescription` or move to an offscreen `grid` that mirrors the view (decision for M10-T05). |
| R2 | At the end of a game the live region says what the last command opened and then the outcome, as one message (since M3-T15; before, only the outcome was heard): "Opened 14 cells. You cleared the board in 12.3 seconds." or "You hit a mine. Game over." (a plain click on a mine opened nothing), and the result heading, which takes the focus, says "You hit a mine" or "You cleared the board". A screen reader may read both. | 4.1.3 Status messages | 🟢 Minor | **Heard in M3-T11 (NVDA):** the win message was spoken once; a loss gave the finished board and the outcome. No repeat was reported. Whether it is too much was not judged, so the finding stays open and leans to fine. If it is noisy, drop the end-of-game message from the region and keep the heading, or keep the time in the region only. |
| R3 | The HUD readouts (time, mines left) are plain text and not live (a tenth-of-a-second announcement would be noise). Mines left is not spoken when a flag is placed (confirmed in M3-T11: NVDA says that a flag was placed, with no count). | 4.1.3 Status messages | 🟢 Minor | Consider "Flag placed at row 3, column 4. 9 mines left." and a key that reads the clock. |
| R4 | Announcements are built from engine events only (`describeEvent`). A loss names no cell: `gameLost.mineIndex` stays out of every message, so the live region needs no race-specific code and cannot leak a mine position (D-14). | n/a | ✅ Pass | Keep it so when `RemoteSession` arrives (M5-T06); the leak test of M5-T05 should include the live region. |

### Color contrast check

Computed by the existing tests, not seen in a browser.

| Element | Ratio | Required | Pass? |
|---------|-------|----------|-------|
| Number glyphs 1 to 8 on the revealed cell, light and dark | at least 4.5:1 (`tokens.test.ts`) | 4.5:1 | ✅ |
| Flag pole and mine on hidden and revealed cells | at least 4.5:1 (`glyphContrast.test.ts`) | 3:1 | ✅ |
| Flag cloth and the wrong-flag cross | at least 3:1 (`glyphContrast.test.ts`) | 3:1 | ✅ |
| Cursor ring (accent) on hidden and revealed cells | at least 3:1 (`glyphContrast.test.ts`) | 3:1 | ✅ |
| Exploded-mine ring (danger) on the revealed cell; the mine inside it is the text color | at least 3:1 (`glyphContrast.test.ts`, M4-T12) | 3:1 | ✅ (not seen) |
| Text, muted text, accent and danger on their surfaces | at least 4.5:1 (`tokens.test.ts`) | 4.5:1 | ✅ |
| Skip link: surface text on the accent when focused | follows the accent/surface pair above | 4.5:1 | ✅ (not seen) |

### Keyboard navigation

| Element | Tab order | Enter / Space | Escape | Arrow keys |
|---------|-----------|---------------|--------|------------|
| Skip link (play screen only) | 1 | Moves the focus to the board | - | - |
| Theme button | 2 | Cycles the theme | - | - |
| Board (canvas, `application`) | 3 | Space reveals, Enter or C chords, F flags (at the cursor) | not used | Move the cursor, stop at the edges |
| Move-limit "New board" (only when stuck) | before the board | Starts a new board | - | - |
| "Change difficulty" | after the board | Back to the menu | - | - |
| `R` / `Shift+R` | not a tab stop | New board / retry the same board, only while the focus is in the game region | - | - |

### Screen reader (expected, and heard in M3-T11)

NVDA (probably with Brave; the mode was not noticed), 2026-11-29 and 2026-11-30. The notes are short because NVDA was new to the developer.

| Element | Announced as (expected) | Heard (NVDA) | Issue |
|---------|-------------------------|--------------|-------|
| Board on focus | "Minesweeper board, 9 by 9, application", then the key help | The key help was heard. The role was not written down. | U2 and R1 stay open. |
| Arrow key | "Row 4, column 5, hidden" | Said on each press. | None. |
| Space on a hidden cell | "Revealed 2 at row 4, column 5." or "Opened 14 cells." | Worked. | None. |
| F | "Flag placed at row 4, column 5." | A flag and its place were said. | R3: mines left is not said. |
| End of a game | "Opened 14 cells. You cleared the board in 12.3 seconds." (one message), then the heading | Once, for a win. | R2 stays open, leaning to fine. |
| Result board | image "Finished board, 9 by 9. You cleared the board." | The finished board and the outcome were read, on a win and on a loss. | P1 unchanged. |
| "Your records" dash | A dash, or nothing | Skipped. | U3. |
| New game | "New game: Beginner, 9 by 9, 10 mines." | Heard. | None. |

### Priority fixes

1. **Try the `application` role again with a screen reader, writing down the role heard and the mode** (R1, U2, R2). M3-T11 showed that the keys and the live region work in NVDA; it did not settle the role or the length of the key help. Do it before M10-T05 plans any redesign.
2. **Touch targets and touch controls** (O2) — blocks touch play and fails a 2.2 AA criterion; part of M10-T04.
3. Smaller: the second focus frame (O6), the blank areas and `R` (O7), the dash in the records table (U3), the labels "Mines left" and 3BV (U4), mines left in the flag message (R3), Home/End keys (O3), a board border in dark mode (P2), scrolling the cursor into view at high zoom (P3).

### Carried over from the earlier tasks

The M3-T03 to M3-T07 notes in `DECISIONS.md` listed material for this file; where it ended up: the focusable `img` (closed, R1); the ring shown only after the first key (closed for keyboard focus, O5); cursor moves not announced (closed); the global `R` (closed, O1); the skip link target (closed); the board's accessible name without the outcome on the result screen (closed, P1); the exploded mine is not marked on the board (decided in [ADR-018](adr/ADR-018-exploded-mine-marker.md) and built in M4-T12: an optional `GameView.explodedMine`, drawn as a ring around the mine; the live region still names no cell; what is left is a manual look, E1 below); the "Your records" table dash for a missing number (confirmed in M3-T11: NVDA skips it; now U3); the stuck message `role="alert"` (kept).

### Results of M3-T11

Run by the developer on 2026-11-29 and 2026-11-30 (Brave 1.100.58 on Windows 11, 2560 x 1440 screen, window width not recorded; NVDA probably with Brave, mode not noticed). The list "Playing the app by hand" in `DEVELOPMENT_GUIDE.md` was followed; the notes are in `docs/workflow/sessions/2026-11-29-M3-T11.md`.

- **Worked as written:** all three difficulties to a win and a loss, with the mouse and with the keyboard; the clock, the counter and the result screen; "New board", "Retry this board" and "Change difficulty"; `R` and `Shift+R` (the same board again, mines compared), also from the result screen, and a held key restarts once; `Ctrl+R` reloads to the menu in the system theme; the records table (best time set, retries not counted, kept after a reload, junk in `minesweeper.stats` ignored).
- **`R` and the focus (M3-T12):** `R` does nothing with the focus on the page heading or on the theme button, as intended (the button shows a frame after the key, which is the browser's focus-visible rule). It works after a click in some blank areas of the region and not outside it; see O7.
- **Expert board:** scales with the window width down to the minimum cell size, then the wrapper scrolls sideways, as designed. The height does not follow, so on a short window the page scrolls vertically; that is the M3-T03 design (the width decides), not a defect, and a layout that also fits the height belongs to M10-T04 and M10-T06. Smoothness: the developer reports that the expert board feels smooth.
- **Skip link:** visible only while it has the focus and present only on the play screen, so it shows "sometimes"; the developer's note does not say what they expected.
- **Not tried:** JAWS, VoiceOver, a touch device, zoom, forced colors, low vision; the role NVDA announced and its mode were not written down.

## Ghost race (M4-T05)

Written in M4-T05, on paper and from jsdom and Playwright tests only: nobody has played the ghost race with a screen reader, a touch device or a keyboard-only run by hand. Standard: WCAG 2.1 AA. Open issues: 7, none critical, all minor (L7 came with M5-T08). M10-T05 starts from this table as well.

| # | Issue | WCAG | Severity | Recommendation |
|---|---|---|---|---|
| G1 | There is no skip link in a race (`SkipLink` shows only while the screen is `playing`), and the board comes after the heading, the HUD, the two lanes and the mini board. The first Tab after the countdown is already on the board (it has the focus), so the cost is for a user who tabs back. | 2.4.1 Bypass Blocks | Minor | Show the skip link on the race screen once the board exists, or give the lanes no tab stop (they have none today). |
| G2 | The countdown (about 3 seconds) cannot be skipped, paused or lengthened, and a screen reader that is still speaking "Ghost race starting in 3." may cut or delay the numbers. The race itself starts at the same moment for everyone, as in a real race. | 2.2.1 Timing Adjustable (a real-time event is an exception) | Minor | Decide in M6-T04 (the server countdown replaces this placeholder) whether to give a spoken lead-in before the clock starts. |
| G3 | The lanes are `progressbar`s with a value text ("51 of 71 safe cells") but are not live, so a screen reader user hears nothing of the ghost's progress during the race; they learn that the ghost finished first only from the result heading. The silence is deliberate (an update every tenth of a second would be noise). | 1.3.1, 4.1.3 Status Messages | Minor | Test with a screen reader; if it is too quiet, announce the ghost's progress at a coarse step (every 25%). |
| G4 | The mini board is a canvas with a static name ("Your ghost's board, 9 by 9"); what it shows is not available as text. The lanes carry the numbers. | 1.1.1, 1.3.1 | Minor | Same as P1 for the finished board: a text description if users ask for it. |
| G5 | The bars differ by label and by the number beside them, and by fill color (accent and muted text); the contrast of each fill against the track was not computed. | 1.4.11 Non-text Contrast | Minor | Add the pairs to `glyphContrast.test.ts` or `tokens.test.ts`. |
| G6 | At the end of a race the live region says the last command ("You cleared the board in 12.3 seconds.") and the result heading takes the focus and says who won, so a win is spoken twice, as in R2 for solo play. | 3.2.2, 4.1.3 | Minor | Decide with R2 after a screen reader pass. |

Keyboard order of the race screen: heading (focus on mount), then, after the countdown, the board (it takes the focus), "Leave race". `R` and `Shift+R` are not heard (the screen is not inside the game region). On the result screen: the heading takes the focus, then "Race again", "Change difficulty"; the finished board is an image and not a tab stop.

## Exploded-mine marker (M4-T12)

The mine that ended a lost game is drawn as the usual mine inside a ring in the danger color ([ADR-018](adr/ADR-018-exploded-mine-marker.md); `GameView.explodedMine`, released like `exposedMines`). It is a shape cue, so the marker does not rely on color alone (WCAG 1.4.1), and the ring is checked at 3:1 against the revealed cell in every theme by `glyphContrast.test.ts` (WCAG 1.4.11). The live region is unchanged: `describeEvent` never sees the field, and a test says a loss still names no cell. The closed finding is the missing marker (M3-T03, M3 review M4, M4 review I3). One item is open, for a person in a real browser, because the sandbox has none:

| # | Issue | WCAG | Severity | Recommendation |
|---|-------|------|----------|----------------|
| E1 | Whether the ring reads as "this is the mine you hit" next to the other mines, in the light and the dark theme, on the 9 by 9 and on the 30 by 16 board (a 16 pixel cell leaves a ring about 2 pixels wide). | 1.4.11 | Minor | Look at a lost board in both themes and at the smallest cell size; if the ring is lost at 16 pixels, thicken it or add a fill (`drawExplosionRing`). Partly done in the M4 re-review (2026-12-10): on the production build in Chromium (the npm build, 3x device scale) a lost 9 by 9 board shows the hit mine inside a clearly readable ring, in the light and in the dark theme; the 16 pixel cell of the expert board and a person's eye are still open. |

The cursor ring cannot sit on the marker in the app today: a lost game leaves the play screen at once, and the finished board on the result screen has no cursor. The renderer still draws the cursor on top (a unit test pins it), so the two frames stay readable if that ever changes. A screen reader user is told that they hit a mine and gets no position, as before (R4). The result board's accessible name does not change (P1).

## Online race (M5-T07)

Written in M5-T07, on paper and from jsdom tests only: nobody has played the online race with a screen reader, a touch device or a keyboard-only run by hand, and the screens were not seen in a browser. Standard: WCAG 2.1 AA. Open issues: 6, none critical, all minor. M10-T05 starts from this table as well.

| # | Issue | WCAG | Severity | Recommendation |
|---|---|---|---|---|
| L1 | There is no skip link and there are no restart keys on the online screens (`SkipLink` shows only while the screen is `playing`). On the race screen the board takes the focus when the race starts, after the heading, the clock, the mine counter and the two lanes, so the cost is for a user who tabs back. Same as G1. | 2.4.1 Bypass Blocks | Minor | Decide with G1: extend the skip link to the race screens. |
| L2 | The countdown (about 3 seconds, set by the server) cannot be skipped, paused or lengthened. Its big number is `aria-hidden` and its words ("Race starts in 3.", "2.", "1.") go through the polite live region, which a screen reader that is still speaking may cut or delay. Same as G2. | 2.2.1 Timing Adjustable (a real-time event is an exception) | Minor | Listen with a screen reader; a longer countdown is a server rule (M6-T04). |
| L3 | The match code is shown as large, letter-spaced text in a group named "Match code, shared with your friend". The live region spells it ("A B C 2 3 4") when the lobby opens, but on the page a screen reader reads "ABC234" as one word. | 1.3.1, 3.3.2 | Minor | Listen with a screen reader; consider a spelled-out `aria-label` or a visually hidden spelling on the code. |
| L4 | The other player's lane is a `progressbar` that is not live, so a screen reader user hears nothing of the other player's progress during the race, and it is the main thing a sighted player watches in a race against a person. The silence is deliberate (an update every tenth of a second would be noise). Same as G3. | 1.3.1, 4.1.3 | Minor | Decide with G3: announce on request (a key that reads both counts), or at fixed steps. |
| L5 | The borders of the difficulty select and the code field use the hidden-cell color against the surface, and the dots that show Ready and the connection state and the fills of the lanes are accent, muted and danger colors; none of these pairs was computed. A control's boundary needs 3:1. | 1.4.11 Non-text Contrast | Minor | Add the pairs to `tokens.test.ts` or `glyphContrast.test.ts` (with G5). |
| L6 | When the connection fails or is lost, the heading takes the focus and the message is a `role="alert"`, so a screen reader may read the same sentence twice (the focus move and the alert). Not heard. | 4.1.3 Status Messages | Minor | Listen with a screen reader; drop the alert role if the heading already says it. |
| L7 | The result screen ends with a plain sentence of numbers, "Round trip to the server: median 3.2 ms, 95th percentile 7.1 ms, slowest 9.0 ms, over 14 commands." It is not a live region and has no heading or label of its own, so a screen reader reads it after the table as one more sentence, which may be noise for a player who only wants the result. It was not listened to. | 1.3.1 Info and Relationships | Minor | Listen with a screen reader; if it is noise, move it behind a "Connection details" disclosure (M10-T05). |

Keyboard order of the online screens: the connection status, then the screen's heading (it has the focus on mount); on the choose step the difficulty select, "Create match", the code field, "Join match", "Back to menu"; in the lobby "Copy code", "I'm ready", "Leave match"; in the race, after the countdown, the board (it takes the focus), then "Leave race"; on the result page the heading takes the focus, then "New match" and "Back to menu". Enter in the code field joins. `R` and `Shift+R` are not heard (the screens are not inside the game region).
