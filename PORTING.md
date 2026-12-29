# How the C++ becomes JavaScript

Read `js/engine.js` first (and `js/paint.js` for drawing). `js/chain.js` is a finished example. Plain browser scripts, no modules, no libraries, no build step:
each file is `(function (SC) { 'use strict'; ... })(typeof window === 'undefined' ? globalThis.SC : window.SC);`

**Port line by line.** Same names, same order of operations, same number and order of random calls. Nothing is improved, simplified away or added.

## Rules (`js/rules-*.js`)
- `SC.define('SkillCheckTiming', { usesPointer(D), usesTyping(D), usesLuck(D), getBands(D), Instance: class extends SC.Check { ... } })`. Leave out what the C++ class does not override. Name is the C++ definition class without `U`.
- Settings: `this.D.MarkerSpeed`, `this.D.bRandomTargets`, `this.D.Targets[0].Center`: C++ property names, already filled in for every setting (presets and defaults come from Unreal, so do not write constructors or defaults). **D is read-only**; never change it.
- Enum settings are strings: `D.Mode === 'SafeDial'`. Buttons are numbers: `SC.Btn.Primary` ... `SC.Btn.Left` (Primary 0, Secondary 1, Up 2, Right 3, Down 4, Left 5).
- Every public or `BlueprintReadOnly` member of the C++ instance keeps its exact name (`Marker`, `bDone`, `MarkerAlpha`), as do public methods (`GetNextTarget()`), because the drawing code reads them. Struct arrays become arrays of plain objects with the same field names. Methods on the definition (`MakePath`, `Extra`) become local functions taking D; if the drawing needs one, also add it to the instance under the same name. The C++ typed getter (`GetTiming()`) is `this.D`; drawing uses `I.D`.
- Set initial member values in the constructor: `constructor(D, params) { super(D, params); this.Marker = 0; }`.
- Points are `{ X, Y }` and are treated as values: assign new objects, never share one you will change. Helpers: `V add sub mul mulv dot cross len dist lerpv norm`, `clamp lerp round sign frac interpTo`.
- `INDEX_NONE` is -1, `NAME_None` is `''`. Characters are number codes.
- `Hit(Band)` with one band argument is `this.HitBand(band)`. `FSkillCheckBand::Find` is `SC.Band.Find`. `Random.FRandRange` etc. exist on `this.Random`.
- **Floats:** the C++ `float` is 32 bits. Wrap with `f()` (Math.fround) whenever a `float` member or local that is added to over time, or compared with a limit, is assigned: `this.Marker = f(this.Marker + ...)`. `double` and `FVector2D` values are not wrapped; `FVector2f` are. Integer division truncates: `Math.trunc(a / b)`.
- **Order of random calls:** Unreal's Windows compiler evaluates the arguments of `FVector2D(Random.A(), Random.B())` last to first, so draw Y before X. The recorded attempts show it when this is wrong.
- Remember to port `OnAutoPlay` (the built-in player), `GetProgress`, `OnTimeUp`, `SetAutoPlay` overrides.

Test with `node test/replay.js Timing Aim` (kinds) or `node test/replay.js --entry SweepBar -v` (one check, details). Every recorded attempt from Unreal must end the same, and the built-in player must make the same runs.
If a few differ, look for a missing `f()`, a different order of random calls or an early return before suspecting anything else. Never loosen the test.

## Drawing (`js/draw-*.js`)
- `SC.paint({ Bar(I, bCross) { ... }, ... })` adds painter methods, called with `this` as the painter. `SC.views.SkillCheckTiming = function (I, View) { ... }` picks one, as `FSkillCheckPainter::Draw` does.
- `FV` is `V(x, y)`: no operator overloading, so use `add/sub/mul` or write the parts out. `S.` is `this.S` (theme colours are `[r,g,b,a]` 0-255), `W.` is `this.W` with `LastHit`, `LastMiss`, `LastTick`, `LastWarning`, `TickStrength`, `Since(time)`. `I.GetTiming()` is `I.D`.
- `FMath::Lerp` of two colours is `SC.mix(a, b, t)`. `FLinearColor(r,g,b)` written out is `SC.linear(r,g,b)`. `GetLuminance` is `SC.luminance`. `FName::NameToDisplayString` is `SC.display`.
- `Up()` does nothing; skip it. Where the C++ saves or lowers `Layer` to draw underneath, move those calls earlier instead.
- It runs for up to a dozen checks at once: no allocations in tight loops when avoidable, no `shadowBlur`, no `filter`.
