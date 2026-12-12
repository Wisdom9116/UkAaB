BUBBLE SKIES — A REASONABLE CLONE GUIDE
======================================

This folder is a small, complete bubble shooter. It has no build step and no
dependencies, so you can copy the folder, edit it, and open it. If you want to
learn how a game like this is made and then build your own version, read the
files in this order.

1. index.html  — the stage
   It defines the score bar, the canvas layers, the launcher, the boosters and
   the dialogs (<dialog> elements are used as menus). It loads one script,
   game.js, as a module. The rest of the UI is SVG symbols in the same file.

2. style.css — the look
   A background painting, CSS variables set from JavaScript for sizes, and
   everything positioned proportionally. The playfield is drawn on canvases,
   not with HTML, for speed.

3. engine.js — the rules (no browser code in here)
   - WIDTH = 11 columns, LIMIT = 11 rows before you lose.
   - The board is a flat array. Each cell has an (x, y) centre and six
     neighbours, because rows are offset by half a bubble.
   - trace(board, startY, angle) shoots a ray from the launcher, reflects it off
     the walls, finds the first bubble circle it touches, and returns both the
     path (for the dotted guide and the animation) and the empty cell closest to
     the impact (where the new bubble lands).
   - land() applies the shot: put the bubble down, flood-fill same-colour
     neighbours, pop groups of 3+, then flood-fill from the ceiling to find any
     bubbles that lost their support and drop them.
   - levels[] holds 24 ceiling profiles and shot budgets. A profile is 11 digits:
     how many rows are filled in each column. Level 1 is special and uses a
     hand-written opening board.
   - Scoring: 10 per popped bubble, 20 per dropped bubble, a streak bonus, and
     15 per unused shot when the board is cleared. STAR_MARKS turns the score
     into 1-3 stars.

4. game.js — the glue
   Pointer and keyboard input, the aim angle, swapping bubbles, arming boosters,
   opening the correct dialog, localStorage saves, and the animation loop that
   calls into scene.js.

5. scene.js — drawing
   Draws cached bubble sprites on a board canvas and the guide/flight/effects on
   a second canvas. Every position is in bubble diameters, multiplied by one
   unit size, so the same code works on a phone and a desktop.

6. marbles.js — the bubbles
   Each colour is painted once into a small offscreen canvas (gradients and a
   highlight) and then blitted everywhere. This is why the game stays fast.

7. sound.js — audio
   Tiny Web Audio chimes, synthesised at runtime, so there are no sound files.

HOW TO MAKE YOUR OWN
--------------------
Legal note: copy mechanics, not artwork or names. Bubble-shooter rules are a
genre, but the paintings, the character, the wordmark, fonts and level data in
this folder belong to this project. Replace the files in art/ and fonts/ (or
keep the OFL fonts and their licences) and pick your own name before sharing.

Quick personalisation ideas, easiest first:
- Name: in the Studio, set the game title and export. index.html reads
  window.BUBBLE_SKIES_TITLE and swaps the wordmark for text with that name.
- Colours: marbles.js, the `colors` array at the top. Each colour is six shades
  from highlight to rim.
- Difficulty: engine.js, `levels`. Raise a digit for a taller column, lower the
  shot budget, or add rows to make more levels.
- Scoring: engine.js, the gain calculation in land().
- Sky: replace art/sky-painting.webp and art/sky-portrait.webp (keep the same
  file names and roughly the same shapes).
- Character: replace art/pip.webp with a transparent PNG/WebP.
- Sound: sound.js, the frequencies in each effect.

HOW TO RUN YOUR CLONE
---------------------
Browsers block ES modules on file:// URLs, so serve the folder:
    python3 -m http.server 8080
then open http://localhost:8080
On Android, the Bubble Skies APK itself is a WebView that serves its assets, so
a clone packaged the same way works offline too.
