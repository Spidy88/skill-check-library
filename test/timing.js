// Checks that live input is judged by when it happened: the same presses at the same moments must end the same at every frame rate.
//   node test/timing.js            needs nothing from Unreal
//   node test/timing.js old.js     the same with another version of js/play.js, to compare
// The page is simulated: a clock, frames and events, with the real js/play.js between them and the rules.
const path = require('path'), js = path.join(__dirname, '..', 'js');
const handlers = {}, fail = [];
let clock = 0, nextFrame = null;
globalThis.window = globalThis;
Object.assign(globalThis, {
	matchMedia: () => ({ matches: false }), addEventListener: (type, f) => { handlers[type] = f; },
	requestAnimationFrame: f => { nextFrame = f; }, Element: class {}, document: { activeElement: null, body: null },
	IntersectionObserver: class { observe() {} unobserve() {} },
});
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
console.error = e => { fail.push(String(e && e.stack || e)); };
for (const file of ['engine', 'data', 'chain', 'rules-core', 'rules-action', 'rules-puzzle']) require(path.join(js, file + '.js'));
const SC = globalThis.SC;
SC.sound = { wake() {}, play() {} };
SC.View = class { constructor() { this.top = 0; } SetCheck() {} draw() {} toPlay(X, Y) { return { X, Y }; } };
require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(js, 'play.js'));
SC.look = { CornerRadius: 0 };
SC.run();

const canvas = { style: {}, classList: { add() {}, remove() {} }, clientWidth: 760 };
const Codes = ['Space', 'ShiftLeft', 'KeyW', 'KeyD', 'KeyS', 'KeyA'], T = SC.In, STEP = 1000 / 240;
const event = (type, timeStamp, more) => handlers[type]({ timeStamp, target: null, preventDefault() {}, ...more });
/** One attempt, with gap() ms between frames. Events that came in during the frame are handled after it. */
function play(D, params, inputs, gap) {
	clock += 1000;
	const s = new SC.Session(canvas, { get: () => ({ D, params }) });
	s.play();
	const start = clock;
	let i = 0, frame = start + gap() * .37;
	const send = until => {
		for (; i < inputs.length; ++i) {
			const [step, type, button, x, y] = inputs[i], at = start + (step + .5) * STEP;
			if (at >= until) return;
			clock = Math.max(clock, at);
			if (type === T.Press) event('keydown', at, { code: Codes[button], key: 'x' });
			else if (type === T.Release) event('keyup', at, { code: Codes[button], key: 'x' });
			else if (type === T.Pointer) event('pointermove', at, { pointerType: 'mouse', clientX: x, clientY: y });
			else if (type === T.Character) event('keydown', at, { code: 'Key', key: String.fromCharCode(x).toLowerCase() });
		}
	};
	while (s.check.Phase !== 'Finished' && frame - start < 100000) {
		send(frame);
		clock = Math.max(clock, frame + 1); // Drawing starts a little after the frame does.
		const f = nextFrame; nextFrame = null; f(frame);
		frame += gap();
	}
	const R = s.check.Result;
	s.remove();
	return R;
}

let seed = 1;
const uneven = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return 5 + (seed >>> 8) % 85; };
const rates = { '240': () => STEP, '144': () => 1000 / 144, '60': () => 1000 / 60, '30': () => 1000 / 30, '15': () => 1000 / 15, uneven };
const tally = Object.fromEntries(Object.keys(rates).map(r => [r, { n: 0, same: 0, passed: 0 }])), wrong = {}, skipped = new Set(), used = new Set();
let attempts = 0;
for (const e of SC.data.entries) for (const v of [null, ...e.variations]) for (const Difficulty of [.5, 1]) {
	const D = v ? { ...e.def, ...v.set } : e.def, params = { Difficulty, Seed: 7 };
	const hands = SC.create(D, params);
	hands.Begin(); hands.SetAutoPlay(true);
	for (let s = 0; s < 14400 && hands.Phase !== 'Finished'; ++s) hands.StepOnce();
	// Steering by stick is read once per frame, so only presses, the mouse and typing can be exact.
	if (hands.Phase !== 'Finished' || hands.Inputs.some(x => x[1] === T.Axis)) { skipped.add(e.name); continue; }
	++attempts; used.add(e.name);
	const want = hands.Result;
	for (const [name, gap] of Object.entries(rates)) {
		const R = play(D, params, hands.Inputs, gap), t = tally[name];
		const same = R.Outcome === want.Outcome && R.Grade === want.Grade && R.Hits === want.Hits && R.Misses === want.Misses && R.Score === want.Score;
		++t.n; if (R.Outcome === 'Passed') ++t.passed;
		if (same) ++t.same; else (wrong[name] = wrong[name] || new Set()).add(e.name);
	}
}
console.log(`${attempts} attempts on ${used.size} checks (left out in part or whole, because they steer: ${skipped.size})`);
console.log('frame rate   same result');
for (const [r, t] of Object.entries(tally)) console.log(r.padEnd(8) + `${t.same}/${t.n}`.padStart(12) + (wrong[r] ? '   differs: ' + [...wrong[r]].slice(0, 12).join(', ') + (wrong[r].size > 12 ? ' and ' + (wrong[r].size - 12) + ' more' : '') : ''));
for (const f of fail.slice(0, 3)) console.log('error:', f);
const bad = fail.length || Object.values(tally).some(t => t.same !== t.n);
console.log(bad ? 'the frame rate changes some results' : 'the frame rate changes nothing');
process.exitCode = bad ? 1 : 0;
