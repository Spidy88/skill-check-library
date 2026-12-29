// Plays attempts recorded in Unreal through the browser rules and checks they end the same way.
//   node test/replay.js                      everything
//   node test/replay.js Timing Aim           only those kinds (class name without SkillCheck)
//   node test/replay.js --entry SweepBar -v  one check, with details of the first differences
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), web = path.join(root, '..', 'Saved', 'Web');
for (const file of ['engine', 'chain', ...fs.readdirSync(path.join(root, 'js')).filter(x => x.startsWith('rules')).map(x => x.slice(0, -3))]) require(path.join(root, 'js', file + '.js'));
const SC = globalThis.SC, lib = JSON.parse(fs.readFileSync(path.join(web, 'library.json'), 'utf8'));
const args = process.argv.slice(2), loud = args.includes('-v'), at = args.indexOf('--entry'), only = at >= 0 ? args[at + 1] : '';
const kinds = args.filter((a, i) => !a.startsWith('-') && i !== at + 1 || (at < 0 && !a.startsWith('-')));
const defs = {};
for (const e of lib.entries) { defs[e.name + '|'] = e.def; for (const v of e.variations) defs[e.name + '|' + v.name] = v.def; }
const freeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
Object.values(defs).forEach(freeze);
const tally = {}; let bad = 0, all = 0, shown = 0, missing = new Set();
for (const file of fs.readdirSync(web).filter(x => /^traces_\d+\.jsonl$/.test(x))) for (const line of fs.readFileSync(path.join(web, file), 'utf8').split('\n')) {
	if (!line) continue;
	const t = JSON.parse(line), D = defs[t.e + '|' + t.v], kind = D.$.replace('SkillCheck', '');
	if (only ? t.e !== only : kinds.length && !kinds.includes(kind)) continue;
	if (!SC.kinds[D.$]) { missing.add(kind); continue; }
	const run = (inputs, auto) => {
		let first = -1, worst = 0;
		const each = (step, c) => { if (step % 60 === 0) { const d = Math.abs(c.GetProgress() - t.p[step / 60]); worst = Math.max(worst, d || 0); if ((d > .01 || d !== d) && first < 0) first = step; } };
		let c, error = '';
		try {
			if (!auto) c = SC.replay(D, { Difficulty: t.d, Seed: t.s }, inputs, t.steps, each);
			else { c = SC.create(D, { Difficulty: t.d, Seed: t.s }); c.Begin(); c.SetAutoPlay(true); for (let s = 0; s < 14400 && c.Phase !== 'Finished'; ++s) { c.StepOnce(); each(s, c); } }
		} catch (e) { error = e.stack.split('\n').slice(0, 3).join(' '); return { error }; }
		const R = c.Result, same = R.Outcome === t.o && R.Hits === t.hits && R.Misses === t.misses && Math.abs(R.Score - t.score) < 1e-3 && R.Grade === t.grade && Math.abs(R.Seconds - t.sec) < .02;
		return { same, R, first, worst, c };
	};
	const k = tally[t.e] = tally[t.e] || { replays: 0, same: 0, pilots: 0, pilotSame: 0, passed: 0, unrealPassed: 0 };
	const r = run(t.in, false);
	++all; ++k.replays; if (r.same) ++k.same; else { ++bad; if (loud && shown++ < 8) console.log(`${t.e} ${t.v || '-'} d${t.d} s${t.s} ${t.k}: ` + (r.error || `Unreal ${t.o} hits ${t.hits} misses ${t.misses} score ${t.score.toFixed(3)} ${t.sec.toFixed(3)}s; here ${r.R.Outcome} hits ${r.R.Hits} misses ${r.R.Misses} score ${r.R.Score.toFixed(3)} ${r.R.Seconds.toFixed(3)}s; progress first differs at step ${r.first} of ${t.steps}`)); }
	if (t.k === 'auto') { const p = run(null, true); ++k.pilots; if (p.same) ++k.pilotSame; if (p.R && p.R.Outcome === 'Passed') ++k.passed; if (t.o === 'Passed') ++k.unrealPassed; if (p.error && loud && shown++ < 8) console.log(t.e, 'PILOT', p.error); }
}
console.log('check               same result    built-in player: same run   passes here / in Unreal');
for (const [n, k] of Object.entries(tally)) console.log(`${k.same === k.replays ? ' ' : '!'} ${n.padEnd(18)}${(k.same + '/' + k.replays).padStart(8)}${(k.pilotSame + '/' + k.pilots).padStart(20)}${(k.passed + ' / ' + k.unrealPassed).padStart(22)}`);
if (missing.size) console.log('not ported yet:', [...missing].join(', '));
console.log(bad ? `${bad} of ${all} differ` : `all ${all} attempts end the same`);
process.exitCode = bad ? 1 : 0;
