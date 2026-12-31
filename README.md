# Skill check library

**Play it: https://spidy88.github.io/skill-check-library/**

50 skill checks for games, with 254 variations, playable in a browser. Timing bars, parries, lockpicks, fishing, reloads, puzzles and dice: browse them, play them,
change any setting, compare them side by side and copy the result for Unreal Engine.

To run it yourself, open `index.html` by double-clicking it, or put the folder on any web host. There is no build step and no server code.

The Unreal plugins themselves are not in this repository.

| Path | Holds |
|---|---|
| `js/engine.js`, `chain.js`, `rules-*.js` | The rules, repeated from the Unreal plugin step for step |
| `js/paint.js`, `draw-*.js`, `sound.js` | The visuals and tones |
| `js/play.js`, `settings.js`, `app.js`, `site.css` | The page |
| `js/data.js` | Presets, variations, settings and themes. Made from Unreal, never edited |
| `test/`, `tools/` | Checks that both versions agree, and the script that makes `data.js` |

## Where changes are made

This is a copy. The website is worked on inside the Unreal project that holds the plugins, then copied here, so changes made only here are lost at the next copy.
`tools/build-data.js` and `test/replay.js` need files that Unreal exports, so they run only there. The other two run anywhere. `node test/timing.js` checks that
the same presses end the same at every frame rate. `test/mirror.js` is pasted in the browser console and plays every check through real page events.

After changing the library in Unreal, from the project's `Website` folder:

1. `..\Tools\Build.ps1`, then `..\Tools\WebExport.ps1` (about 1.5 minutes together).
2. `node tools/build-data.js` brings new presets, variations and settings to the page.
3. If the C++ rules or drawing changed, repeat the change in `rules-*.js` or `draw-*.js`. `PORTING.md` says how.
4. `node test/replay.js` plays every attempt recorded in Unreal and must end with "all ... attempts end the same".
5. If `js/play.js` changed, `node test/timing.js` must end with "the frame rate changes nothing".
6. `..\Tools\CopyWebsite.ps1` copies the website to its repository folder. Commit there, then `git push origin main main:gh-pages`.
   GitHub Pages shows the `gh-pages` branch, which is always the same as `main`.
