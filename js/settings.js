// The settings panel. Every control comes from the check's own properties in Unreal, so new settings appear by themselves.
(function (SC) {
	'use strict';
	const { display, clamp } = SC, types = SC.data.types, enums = SC.data.enums;
	const has = (n, ...parts) => parts.some(p => n.includes(p));

	/** Settings that do nothing in the current mode are left out. From SSkillCheckGallery.cpp. */
	function relevant(D, n) {
		const is = (...l) => l.includes(n);
		switch (D.$) {
		case 'SkillCheckAim': {
			const t = D.Mode === 'Targets', r = D.Mode === 'Rings';
			if (is('TargetCount', 'AtOnce', 'TargetSeconds', 'TargetSpeed', 'Bands')) return t;
			if (is('Shape', 'PathWidth', 'bHoldToDraw')) return !t && !r;
			if (n.startsWith('Ring')) return r;
			if (is('StickSpeed', 'MissesAllowed')) return !r;
			break;
		}
		case 'SkillCheckSearch':
			if (is('TurnSeconds', 'PickStrength')) return D.Mode === 'Lockpick';
			if (is('HoldSeconds', 'SpotDrift')) return D.Mode === 'Tune';
			if (is('MissesAllowed')) return D.Mode !== 'Tune';
			break;
		case 'SkillCheckEffort':
			if (is('Bands', 'BeatsPerMinute', 'MissesAllowed')) return D.Style === 'Rhythm';
			if (is('MistakeLoss')) return D.Style !== 'Mash';
			break;
		case 'SkillCheckSequence': if (is('ShowSeconds')) return D.Reveal !== 'Visible'; break;
		case 'SkillCheckTiming':
			if (is('bMoveTargetsOnHit')) return D.bRandomTargets;
			if (is('bTargetsInOrder', 'bHitEveryTarget')) return D.Targets.length > 1;
			if (is('AtTheEnd')) return D.MaxTrips !== 1;
			break;
		case 'SkillCheckChase': if (is('MissesAllowed')) return false; break;
		case 'SkillCheckTyping': if (is('TimeLimit')) return D.SecondsPerCharacter <= 0; break;
		case 'SkillCheckCircuit':
			if (is('FlowDelay')) return D.FlowSeconds > 0;
			if (is('SpareTurns')) return !D.bLinked;
			if (is('MissesAllowed')) return D.SpareTurns >= 0 || D.FlowSeconds > 0;
			break;
		case 'SkillCheckUntangle': if (is('MissesAllowed')) return D.DragLimit > 0; break;
		}
		return !['DisplayName', 'Instruction', 'View', 'Mode', 'Style', 'Steering'].includes(n);
	}

	/** Lowest and highest, for the ones a guess gets wrong. */
	const Known = { ReelCount: [1, 6], SymbolsPerReel: [2, 8], SpeedPerReel: [.5, 2], Directions: [2, 4], GapSeconds: [-1, 1.5], BallCount: [1, 4], FlightPerHit: [.85, 1.1], SafeStart: [.5, .99], Link: [0, .9], Taper: [0, 2], HideAbove: [0, 1], DashEvery: [0, 4], HideEvery: [0, 4], LeakPerSecond: [0, .3], StaminaPerStep: [.01, .2], SlideBack: [0, .1], ChaserSpeed: [0, .15], SignCount: [2, 40], Difference: [.01, .5], PinCount: [1, 8], AngleTolerance: [10, 90], WallHeight: [0, .4], TargetNearest: [.2, 1], TargetFarthest: [.2, 1], Columns: [2, 9], Rows: [2, 9], SpareTurns: [-1, 10], SpareMoves: [-1, 12], FlowSeconds: [0, 4], FlowDelay: [0, 15], HarderAdds: [0, 6], Points: [4, 16], ExtraWires: [0, 12], LockedPoints: [0, 6], DragLimit: [0, 20], DiceCount: [1, 5], Sides: [2, 20], TargetNumber: [1, 30], Bonus: [0, 12], PerfectNudge: [0, 12], GoodNudge: [0, 12], BadNudge: [0, 12], StartReward: [1, 30], Goal: [10, 400], TimeLimit: [0, 60, 1], BeatsPerMinute: [40, 220, 1], LeadIn: [0, 3], RingLink: [-1, 1], StrainAbove: [0, 1.2], SpeedPerHit: [.5, 2], SizePerHit: [.5, 2], Lanes: [1, 4], RingCount: [1, 6], NoteCount: [1, 40], TargetCount: [1, 40] };
	function range(p, value) {
		const n = p.n, whole = p.t === 'int';
		let lo = 0, hi, step = whole ? 1 : 0;
		if (Known[n]) { [lo, hi] = Known[n]; step = Known[n][2] || step; }
		else if (whole) { hi = Math.max(8, value * 2); lo = ['MissesAllowed', 'MaxTrips', 'GrowPerRound'].includes(n) ? 0 : 1; }
		else if (has(n, 'Chance', 'Center', 'Start', 'End', 'Roam', 'Variation')) hi = 1;
		else if (has(n, 'Size', 'Width', 'Tolerance')) { lo = .002; hi = Math.max(.05, value * 3); }
		else { hi = Math.max(1, value * 3); if (value > 0 && n.includes('Seconds')) lo = .05; }
		// Unreal's own limits come first, and the check's own value is always reachable.
		if (n === 'GapSeconds' && p.min !== undefined) lo = p.min;
		if (p.max !== undefined) hi = Math.min(hi, p.max);
		lo = Math.min(lo, value); hi = Math.max(hi, value);
		return { lo, hi, step: step || (hi - lo) / 200 };
	}
	const show = (v, step, hi) => step >= 1 ? String(Math.round(v)) : Number(v).toFixed(hi < .2 ? 3 : 2);
	const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
	const title = n => display(n, true).replace(/ (\w)/g, (m, c) => ' ' + c.toLowerCase());
	SC.settingTitle = title;

	let ids = 0;
	const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
	SC.el = el;

	/** One slider, switch, choice or text box. set(value, done) runs while it moves and once more when let go. */
	function slider(name, tip, r, get, set, original) {
		const id = 'set' + ++ids, out = el('output', { htmlFor: id }), input = el('input', { type: 'range', id, min: r.lo, max: r.hi, step: r.step, value: get() });
		const box = el('div', { className: 'set' }, el('label', { htmlFor: id }, name, out), input);
		if (tip) box.append(el('small', {}, tip));
		const refresh = () => { out.textContent = show(get(), r.step, r.hi); box.classList.toggle('changed', original !== undefined && Math.abs(get() - original) > 1e-6); };
		input.addEventListener('input', () => { set(r.step >= 1 ? Math.round(+input.value) : +input.value, false); refresh(); });
		input.addEventListener('change', () => { input.blur(); set(get(), true); });
		refresh();
		return box;
	}
	function toggle(name, tip, get, set, original) {
		const button = el('button', { type: 'button', className: 'toggle' }), label = el('span', { id: 'set' + ++ids }, name), box = el('div', { className: 'set' }, el('div', { className: 'pair' }, label, button));
		button.setAttribute('aria-labelledby', label.id);
		if (tip) box.append(el('small', {}, tip));
		const refresh = () => { button.textContent = get() ? 'On' : 'Off'; button.setAttribute('aria-pressed', get()); box.classList.toggle('changed', original !== undefined && get() !== original); };
		button.addEventListener('click', () => { set(!get(), true); refresh(); });
		refresh();
		return box;
	}
	function choice(name, tip, list, get, set, original) {
		const id = 'set' + ++ids, select = el('select', { id }), box = el('div', { className: 'set' }, el('label', { htmlFor: id }, name, select)), small = el('small', {});
		for (const [v] of list) if (!v.startsWith('Custom')) select.append(el('option', { value: v }, display(v)));
		select.value = get(); box.append(small);
		const refresh = () => { const own = (list.find(l => l[0] === get()) || [])[1] || ''; small.textContent = own && own !== display(get()) ? own : tip || ''; box.classList.toggle('changed', original !== undefined && get() !== original); };
		select.addEventListener('change', () => { set(select.value, true); refresh(); select.blur(); });
		refresh();
		return box;
	}

	/** Builds the panel. D is the copy being edited, Base the untouched one, params the start settings. changed(done, rebuild) follows every edit. */
	SC.buildSettings = (host, D, Base, params, changed) => {
		const open = new Set([...host.querySelectorAll('details[open]')].map(d => d.dataset.group)), first = !host.childElementCount || host.dataset.kind !== D.$;
		host.dataset.kind = D.$;
		host.textContent = '';
		const group = (name, isOpen) => { const d = el('details', { open: first ? isOpen : open.has(name) }, el('summary', {}, name)); d.dataset.group = name; host.append(d); return d; };
		const groups = new Map(), into = name => { if (!groups.has(name)) groups.set(name, group(name, name !== 'Speed and size at each end of the dial')); return groups.get(name); };
		const add = (where, p, obj, base, name, tip) => {
			const n = p.n, get = () => obj[n], set = (v, done) => { obj[n] = v; changed(done, p.t.startsWith('ESkill') || p.t === 'bool' || p.t === 'int' && n !== 'MissesAllowed' || n === 'FlowSeconds' || n === 'SecondsPerCharacter'); }, orig = base ? base[n] : undefined;
			if (p.t === 'float' || p.t === 'int') where.append(slider(name || title(n), tip === undefined ? p.tip : tip, range(p, orig === undefined ? obj[n] : orig), get, set, orig));
			else if (p.t === 'bool') where.append(toggle(name || title(n), p.tip, get, set, orig));
			else if (enums[p.t]) where.append(choice(name || title(n), p.tip, enums[p.t], get, set, orig));
		};
		const all = types[D.$].filter(p => relevant(D, p.n));
		for (const p of [...all.filter(p => !p.shared), ...all.filter(p => p.shared)]) {
			if (p.n === 'Bands') D.Bands.forEach((b, i) => { const base = (Base.Bands[i] || b).Size; into(p.c).append(slider(b.Grade + ' size', i ? '' : 'How close still earns the grade.', { lo: .005, hi: Math.max(.4, base * 3), step: .001 }, () => b.Size, (v, d) => { b.Size = v; changed(d); }, (Base.Bands[i] || {}).Size)); });
			else if (p.t === 'text[]') {
				const id = 'set' + ++ids, text = el('textarea', { id, value: D[p.n].join('\n'), spellcheck: false }), box = el('div', { className: 'set' }, el('label', { htmlFor: id }, title(p.n)), el('small', {}, 'One on each line. Letters, digits and spaces.'), text);
				text.addEventListener('change', () => { const l = text.value.split('\n').map(x => x.replace(/[^a-z0-9 ]/gi, '').trim()).filter(Boolean); if (l.length) { D[p.n] = l; changed(true); } });
				into(p.c).append(box);
			} else if (p.t === 'SkillCheckTarget[]') {
				const where = into(p.c);
				if (D.bRandomTargets) {
					const real = () => D.Targets.filter(t => !t.bDecoy).length, lay = (good, bad) => { D.Targets = Array.from({ length: good + bad }, (x, i) => ({ ...(D.Targets[i] || D.Targets[0]), bDecoy: i >= good })); changed(true, true); };
					const was = Base.Targets.filter(t => !t.bDecoy).length;
					where.append(slider('Targets', '', { lo: 1, hi: 5, step: 1 }, real, (v, d) => { if (v !== real()) lay(v, D.Targets.length - real()); }, was), slider('Decoys', 'Hitting one is a mistake.', { lo: 0, hi: 3, step: 1 }, () => D.Targets.length - real(), v => { if (v !== D.Targets.length - real()) lay(real(), v); }, Base.Targets.length - was));
				} else D.Targets.forEach((t, i) => { for (const q of types.SkillCheckTarget) if (q.t === 'float' && !(q.n === 'SizeScale' && D.Targets.length < 2)) add(where, q.n === 'MoveSpeed' ? { ...q, max: 1 } : q, t, Base.Targets[i], (D.Targets.length > 1 ? `Target ${i + 1}: ` : 'Target ') + title(q.n).toLowerCase(), i ? '' : q.tip); });
			} else if (p.t === 'SkillCheckDifficultyRange') { const where = into('Speed and size at each end of the dial'); for (const q of types.SkillCheckDifficultyRange) add(where, { ...q, min: .1, max: 3, n: q.n }, D[p.n], Base[p.n]); }
			else add(into(p.shared ? 'Rules' : p.c || 'Rules'), p, D, Base);
		}
		// The game and the player can both bend a check without editing it.
		const M = params.Modifiers, A = params.Accessibility, game = group('Bonuses from your game', false), player = group('Player options', false);
		const num = (o, n, name, tip, lo, hi, step, orig) => slider(name, tip, { lo, hi, step }, () => o[n], (v, d) => { o[n] = v; changed(d); }, orig);
		game.append(num(M, 'SpeedScale', 'Speed', 'From character stats, tools or injuries.', .3, 2, .05, 1), num(M, 'SizeScale', 'Target size', '', .3, 3, .05, 1), num(M, 'TimeScale', 'Time allowed', '', .3, 3, .05, 1), num(M, 'ExtraMisses', 'Extra misses', '', 0, 5, 1, 0));
		if (D.$ === 'SkillCheckDice') game.append(num(M, 'RollBonus', 'Roll bonus', 'Added to every dice roll.', 0, 10, 1, 0));
		player.append(num(A, 'GameSpeed', 'Game speed', 'Offer these in your options menu.', .3, 1.5, .05, 1), num(A, 'TargetSize', 'Bigger targets', '', .5, 3, .05, 1));
		for (const [n, name, tip] of [['bHoldInsteadOfMash', 'Hold instead of mash', 'Holding a button counts as tapping it quickly.'], ['bNoTimeLimits', 'No time limits', ''], ['bAutoPass', 'Pass automatically', '']]) player.append(toggle(name, tip, () => A[n], (v, d) => { A[n] = v; changed(d); }, false));
		player.append(toggle('Same layout every time', 'Uses one seed, so nothing moves between tries.', () => params.Seed !== 0, (v, d) => { params.Seed = v ? 12345 : 0; changed(d); }, false));
	};

	/** What differs, as [path, type, value, from]. */
	SC.changes = (D, Base) => {
		const out = [];
		for (const p of types[D.$]) {
			if (same(D[p.n], Base[p.n]) || p.t === 'object') continue;
			if (p.n === 'Bands' && D.Bands.length === Base.Bands.length) D.Bands.forEach((b, i) => { for (const k of ['Size', 'Score']) if (b[k] !== Base.Bands[i][k]) out.push([`Bands[${i}].${k}`, 'float', b[k], Base.Bands[i][k], `${b.Grade} ${k.toLowerCase()}`]); });
			else if (types[p.t]) { for (const q of types[p.t]) if (!same(D[p.n][q.n], Base[p.n][q.n])) out.push([`${p.n}.${q.n}`, q.t, D[p.n][q.n], Base[p.n][q.n], title(q.n)]); }
			else out.push([p.n, p.t, D[p.n], Base[p.n], title(p.n)]);
		}
		return out;
	};
	const num = (v, int) => int ? String(Math.round(v)) : String(+Number(v).toPrecision(4));
	const code = (type, v) => type === 'int' ? num(v, true) : type === 'float' ? (s => (s.includes('.') ? s : s + '.0') + 'f')(num(v)) : type === 'bool' ? String(v) : enums[type] ? `${type}::${v}` : null;
	const targets = l => l.map(t => `{ ${['Center', 'SizeScale'].map(k => code('float', t[k])).join(', ')}, ${t.bDecoy}, ${code('float', t.MoveRange)}, ${code('float', t.MoveSpeed)} }`).join(', ');
	const quote = s => JSON.stringify(s);
	/** Names a value for people. */
	const say = (type, v) => type === 'int' ? num(v, true) : type === 'float' ? num(v) : type === 'bool' ? (v ? 'on' : 'off') : type === 'SkillCheckTarget[]' ? `${v.filter(t => !t.bDecoy).length} targets, ${v.filter(t => t.bDecoy).length} decoys` : Array.isArray(v) ? v.length + ' entries' : display(v);
	SC.asList = (entry, variation, D, Base, params) => {
		const l = SC.changes(D, Base), start = variation ? `Variation "${variation.title}" of ${entry.name}` : `Preset ${entry.name}`;
		return [start + (variation ? ` (Make Variation: ${entry.name}, ${variation.name})` : ` (asset DA_${entry.name})`), `Difficulty: ${num(params.Difficulty)}`, ...l.map(([path, type, v, from, name]) => `${name}: ${say(type, v)} (was ${say(type, from)})`), ...(l.length ? [] : ['No settings changed'])].join('\n');
	};
	SC.asCode = (entry, variation, D, Base, params) => {
		const l = SC.changes(D, Base), chain = entry.group === 'Chains', out = [];
		if (chain) out.push(`// ${D.DisplayName} is built in the demo gallery, not a library preset.`, `USkillCheckChain* Check = /* your chain */;`);
		else { const make = variation ? `MakeVariation("${entry.name}", "${variation.name}")` : `MakePreset("${entry.name}")`; out.push(l.length ? `auto* Check = CastChecked<U${D.$}>(USkillCheckLibrary::${make});` : `USkillCheckDefinition* Check = USkillCheckLibrary::${make};`); }
		for (const [path, type, v] of l) { const c = type === 'SkillCheckTarget[]' ? `{ ${targets(v)} }` : type === 'text[]' ? `{ ${v.map(quote).join(', ')} }` : code(type, v); out.push(c === null ? `// ${path} also differs` : `Check->${path} = ${c};`); }
		out.push('', 'FSkillCheckStartParams Params;', `Params.Difficulty = ${code('float', params.Difficulty)};`);
		const m = params.Modifiers, a = params.Accessibility;
		for (const [k, d] of [['SpeedScale', 1], ['SizeScale', 1], ['TimeScale', 1]]) if (m[k] !== d) out.push(`Params.Modifiers.${k} = ${code('float', m[k])};`);
		for (const k of ['ExtraMisses', 'RollBonus']) if (m[k]) out.push(`Params.Modifiers.${k} = ${m[k]};`);
		for (const k of ['GameSpeed', 'TargetSize']) if (a[k] !== 1) out.push(`Params.Accessibility.${k} = ${code('float', a[k])};`);
		for (const k of ['bHoldInsteadOfMash', 'bNoTimeLimits', 'bAutoPass']) if (a[k]) out.push(`Params.Accessibility.${k} = true;`);
		if (params.Seed) out.push(`Params.Seed = ${params.Seed};`);
		return out.join('\n');
	};
})(window.SC);
