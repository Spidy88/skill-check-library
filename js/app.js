// The pages: browsing every check, and one page for each.
(function (SC) {
	'use strict';
	const { el } = SC, $ = id => document.getElementById(id), data = SC.data, entries = data.entries, byName = new Map(entries.map(e => [e.name, e]));
	const copy = o => JSON.parse(JSON.stringify(o));
	const saved = { get(k) { try { return JSON.parse(localStorage.getItem('skillchecks.' + k)); } catch (e) { return null; } }, set(k, v) { try { if (v === null) localStorage.removeItem('skillchecks.' + k); else localStorage.setItem('skillchecks.' + k, JSON.stringify(v)); } catch (e) { /* private window */ } } };
	const defOf = (entry, variation) => variation ? { ...entry.def, ...variation.set } : entry.def;
	const titleOf = e => e.def.DisplayName;
	const press = (button, on) => button.setAttribute('aria-pressed', on);

	// ---- the shared look
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	function setLook(name) {
		const S = copy(data.themes[name] || data.themes.Night);
		if (S.bShowPanel) S.Panel[3] = 255;
		if (calm) S.Motion = 0;
		SC.look = S;
		document.documentElement.dataset.look = $('look').value = data.themes[name] ? name : 'Night';
		saved.set('look', document.documentElement.dataset.look);
		SC.redrawAll();
	}
	$('look').addEventListener('change', e => { setLook(e.target.value); e.target.blur(); });
	function setSound(on) { SC.sound.volume = on ? .5 : 0; $('sound').textContent = on ? 'Sound on' : 'Sound off'; press($('sound'), on); saved.set('sound', on); }
	$('sound').addEventListener('click', () => { setSound(SC.sound.volume === 0); SC.sound.wake(); $('sound').blur(); });
	setLook(saved.get('look') || 'Night');
	setSound(saved.get('sound') !== false);

	// ---- how to play it, in words and as touch buttons
	const buttonsOf = (e, v) => v && v.buttons && e.group !== 'Chains' ? v.buttons : e.name === 'AlignRings' ? [0] : e.name === 'TwoGauges' || e.name === 'TuneSignal' ? [] : e.buttons;
	const arrows = (e, v) => { const b = buttonsOf(e, v); return { x: e.steer.includes('x') || b.includes(3) || b.includes(5), y: e.steer.includes('y') || b.includes(2) || b.includes(4) }; };
	function howTo(e, v) {
		const a = arrows(e, v), parts = [], touch = SC.input.device === 'touch', click = !e.pointer && buttonsOf(e, v).includes(0), verb = e.steer ? 'steer' : 'press';
		if (e.name === 'Heist') return touch ? 'Each step has its own controls: the buttons below, or your finger on the picture.' : 'Each step has its own controls: Space or click, A and D, and the mouse. Enter restarts, Esc stops.';
		if (e.typing) return touch ? 'Type on your keyboard. This one needs real keys, so use a computer or connect a keyboard.' : 'Type the letters. Esc stops.';
		if (touch) { if (e.pointer) parts.push('touch the picture'); if (click) parts.push('tap the picture or the button'); if (a.x || a.y) parts.push('use the arrow buttons'); }
		else { if (e.pointer) parts.push(buttonsOf(e).includes(0) ? 'aim with the mouse and click' : 'move the mouse'); if (click) parts.push('press Space or click'); if (!e.pointer && (a.x || a.y)) parts.push(a.x && a.y ? `${verb} with WASD or the arrow keys` : a.x ? `${verb} left and right with A and D or the arrow keys` : `${verb} up and down with W and S or the arrow keys`); }
		const s = parts.join(', and ');
		return s[0].toUpperCase() + s.slice(1) + (touch ? '.' : '. Enter restarts, Esc stops.');
	}
	const kindOf = e => e.typing ? 'Typing' : e.pointer ? 'Mouse or touch' : (a => (a.x || a.y) ? 'Directions' : 'One button')(arrows(e));
	/** Buttons under the picture on touch screens. */
	function pads(host, e, session, v) {
		host.textContent = '';
		if (e.typing) return;
		const list = [];
		if (!e.pointer) { const b = buttonsOf(e, v), x = e.steer.includes('x'), y = e.steer.includes('y'); for (const [d, on] of [[5, x], [2, y], [4, y], [3, x], [0, false]]) if (on || b.includes(d)) list.push(d); }
		else if (SC.Apart.has(e.def.View)) list.push(0);
		for (const b of list) {
			const pad = el('button', { type: 'button', className: b ? 'pad' : 'pad wide' }, ['Press', '', '\u2191', '\u2192', '\u2193', '\u2190'][b]);
			pad.setAttribute('aria-label', ['Press', '', 'Up', 'Right', 'Down', 'Left'][b]);
			pad.addEventListener('pointerdown', x => { x.preventDefault(); if (SC.active() !== session()) { session().play(); return; } try { pad.setPointerCapture(x.pointerId); } catch (y) { /* already lifted */ } SC.sound.wake(); SC.input.down(b, 'pad' + b, x); });
			for (const up of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(up, x => SC.input.up(b, 'pad' + b, x));
			pad.addEventListener('contextmenu', x => x.preventDefault());
			host.append(pad);
		}
	}
	const tell = R => { $('status').textContent = R.Outcome === 'Passed' ? `Passed, ${R.Grade}, ${Math.round(R.Score * 100)} percent` : R.Outcome === 'Failed' ? 'Failed' : ''; };

	// ---- browsing
	let hero = null, heroEntry = null, thumbs = [];
	const params = (d = .5) => ({ ...SC.defaultParams(), Difficulty: d });
	function setHero(e, play) {
		heroEntry = e;
		$('heroHow').textContent = `${titleOf(e)}. ${howTo(e)}`;
		pads($('heroPads'), e, () => hero);
		if (!hero) { hero = new SC.Session($('heroCanvas'), { get: () => ({ D: heroEntry.def, params: params() }), onEnd: tell }); SC.observe(hero); SC.hookCanvas($('heroCanvas'), () => hero, () => hero.play()); }
		else if (play) hero.play(); else hero.watch();
	}
	$('heroPlay').addEventListener('click', () => hero.play());
	const Star = ['SweepCircle', 'Parry', 'Slice', 'StopReels', 'Fishing', 'Lockpick', 'TraceShape', 'KeepUp', 'SoftLanding', 'ScrollingNotes', 'RiskyReload', 'WatchRepeat', 'ConnectCircuit', 'PumpItUp', 'DiceRoll', 'LobShot'];
	$('heroNext').addEventListener('click', () => setHero(byName.get(Star[(Star.indexOf(heroEntry.name) + 1) % Star.length]), SC.active() === hero));
	$('heroOpen').addEventListener('click', () => { location.hash = heroEntry.name; });

	const filter = { group: '', kind: '', text: '' };
	function chips(host, key, list) {
		const all = [['', 'All', entries.length], ...list.map(n => [n, n, entries.filter(e => (key === 'group' ? e.group : kindOf(e)) === n).length])];
		for (const [value, name, count] of all) {
			const b = el('button', { type: 'button' }, name, el('small', {}, String(count)));
			b.dataset.value = value; press(b, value === '');
			b.addEventListener('click', () => { filter[key] = value; showCards(); });
			host.append(b);
		}
	}
	chips($('groups'), 'group', [...new Set(entries.map(e => e.group))]);
	chips($('controls'), 'kind', ['One button', 'Directions', 'Mouse or touch', 'Typing']);
	$('search').addEventListener('input', e => { filter.text = e.target.value.trim().toLowerCase(); showCards(); });
	$('clear').addEventListener('click', () => { filter.group = filter.kind = filter.text = $('search').value = ''; showCards(); });
	const words = e => [e.name, titleOf(e), e.def.Instruction, e.group, e.def.View, ...e.variations.map(v => v.title + ' ' + v.text)].join(' ').toLowerCase();

	function thumb(entry) {
		const canvas = el('canvas', {}), a = el('a', { className: 'card', href: '#' + entry.name }, canvas, el('h2', {}, titleOf(entry)), el('p', {}, entry.def.Instruction || (entry.name === 'Heist' ? 'Four checks in a row: pick, crack, sneak, pry.' : 'Win five in a row, each a little harder.')));
		canvas.setAttribute('aria-hidden', 'true');
		const s = new SC.Session(canvas, { get: () => ({ D: entry.def, params: params() }), plain: true, ahead: true });
		a.addEventListener('pointerenter', () => { s.hover = true; }); a.addEventListener('pointerleave', () => { s.hover = false; });
		s.visible = false; SC.observe(s);
		return { a, s };
	}
	const drop = list => { for (const t of list) t.s.remove(); list.length = 0; };
	function showCards() {
		for (const [id, key] of [['groups', 'group'], ['controls', 'kind']]) for (const b of $(id).children) press(b, b.dataset.value === filter[key]);
		drop(thumbs);
		$('cards').textContent = '';
		let group = '';
		for (const e of entries) {
			if (filter.group && e.group !== filter.group || filter.kind && kindOf(e) !== filter.kind || filter.text && !filter.text.split(/\s+/).every(w => words(e).includes(w))) continue;
			if (e.group !== group) { group = e.group; $('cards').append(el('h2', { className: 'group' }, group)); }
			const t = thumb(e); thumbs.push(t); $('cards').append(t.a);
		}
		$('none').hidden = thumbs.length > 0;
	}

	// ---- one check
	let entry = null, variation = null, D = null, start = params(), stage = null, compareBy = 'variation', cards = [], timer = 0;
	const base = () => defOf(entry, variation);
	const remember = () => { const dirty = JSON.stringify(D) !== JSON.stringify(base()) || JSON.stringify(start) !== JSON.stringify(params()); saved.set('edit.' + entry.name, dirty ? { variation: variation ? variation.name : '', D, start } : null); $('reset').disabled = !dirty; };
	const refreshCode = () => { $('code').textContent = SC.asList(entry, variation, D, base(), start); };

	function edited(done, rebuild) {
		clearTimeout(timer);
		timer = setTimeout(() => { remember(); refreshCode(); stage.start(); if (rebuild && done) build(); }, done ? 0 : 120);
	}
	const build = () => SC.buildSettings($('settings'), D, base(), start, edited);
	const showDial = () => { $('difficulty').value = start.Difficulty; $('difficultyOut').textContent = Math.round(start.Difficulty * 100) + '%'; };
	function restage(play) {
		if (!stage) {
			stage = new SC.Session($('stageCanvas'), { plain: true, get: () => ({ D, params: start }), onEnd: tell, onState: s => { const on = s.mode === 'play'; $('play').textContent = on ? 'Play again' : 'Play'; press($('watch'), !on); } });
			SC.observe(stage); SC.hookCanvas($('stageCanvas'), () => stage, () => stage.play());
		} else if (play) stage.play(); else stage.watch();
	}
	function pick(v, keep) {
		variation = v;
		D = copy(base());
		if (keep) { D = { ...D, ...keep.D }; start = { ...params(), ...keep.start }; }
		for (const b of $('picks').children) press(b, b.dataset.value === (v ? v.name : ''));
		$('pickText').textContent = v ? `${v.text} ${v.changes ? 'Changed: ' + v.changes.replace(/\s{3,}/g, ', ') : ''}` : 'The preset as designed.';
		$('how').textContent = howTo(entry, v); pads($('stagePads'), entry, () => stage, v);
		showDial(); build(); refreshCode(); remember();
	}
	const go = (e, v) => '#' + e.name + (v ? '-' + v.name : '');

	function openCheck(e, v) {
		entry = e; start = params();
		const i = entries.indexOf(e), at = n => entries[(i + n + entries.length) % entries.length];
		$('title').textContent = titleOf(e); $('instruction').textContent = e.def.Instruction || 'Several checks played as one.';
		$('prev').href = go(at(-1)); $('next').href = go(at(1)); $('prev').title = titleOf(at(-1)); $('next').title = titleOf(at(1));
		$('luck').hidden = !e.luck;
		$('picks').textContent = '';
		for (const x of [null, ...e.variations]) { const b = el('button', { type: 'button' }, x ? x.title : 'Original'); b.dataset.value = x ? x.name : ''; b.addEventListener('click', () => choose(x)); $('picks').append(b); }
		const keep = saved.get('edit.' + e.name), mine = keep && keep.variation === (v ? v.name : '') ? keep : null;
		pick(v, mine);
		restage(false); compare();
		document.title = titleOf(e) + ' - Skill check library';
	}
	/** Another variation, without leaving the page or losing the dial. */
	function choose(v, play) {
		const wasPlaying = play || SC.active() === stage, d = start.Difficulty;
		pick(v); start.Difficulty = d; showDial(); refreshCode();
		try { history.replaceState(null, '', go(entry, v)); } catch (x) { /* some frames refuse */ }
		restage(wasPlaying);
	}
	$('play').addEventListener('click', () => { stage.play(); $('stageCanvas').scrollIntoView({ block: 'nearest' }); });
	$('watch').addEventListener('click', () => stage.watch());
	$('reset').addEventListener('click', () => { start = params(); pick(variation); stage.start(); });
	$('difficulty').addEventListener('input', e => { start.Difficulty = +e.target.value; $('difficultyOut').textContent = Math.round(start.Difficulty * 100) + '%'; edited(false); });
	$('difficulty').addEventListener('change', e => { e.target.blur(); if (compareBy === 'variation') cards.forEach(c => c.s.start()); });
	const copyText = (button, text) => { $('code').textContent = text; const was = button.dataset.name = button.dataset.name || button.textContent, say = t => { button.textContent = t; setTimeout(() => { button.textContent = was; }, 1600); }; if (!navigator.clipboard) { say('Select it below'); return; } navigator.clipboard.writeText(text).then(() => say('Copied'), () => say('Select it below')); };
	$('copyList').addEventListener('click', e => copyText(e.target, SC.asList(entry, variation, D, base(), start)));
	$('copyCode').addEventListener('click', e => copyText(e.target, SC.asCode(entry, variation, D, base(), start)));

	// ---- side by side
	function compare() {
		drop(cards);
		const host = $('compare');
		host.textContent = '';
		press($('byVariation'), compareBy === 'variation'); press($('byDial'), compareBy === 'dial');
		const e = entry, list = compareBy === 'variation' ? [null, ...e.variations].map(v => ({ v, title: v ? v.title : 'Original', text: v ? v.text : 'As designed.', diff: v ? v.changes.replace(/\s{3,}/g, ', ') : '' })) : [0, .25, .5, .75, 1].map((d, i) => ({ d, v: variation, title: ['Easiest', 'Easier', 'As designed', 'Harder', 'Hardest'][i], text: `Difficulty ${d * 100}%`, diff: '' }));
		for (const c of list) {
			const canvas = el('canvas', { tabIndex: -1 }), def = defOf(e, c.v), open = el('button', { type: 'button' }, 'Open large');
			const box = el('div', { className: 'card' }, canvas, el('div', { className: 'row' }, el('h3', {}, c.title), open), el('p', {}, c.text), ...(c.diff ? [el('p', { className: 'diff' }, c.diff)] : [])), padHost = el('div', { className: 'pads' });
			canvas.setAttribute('role', 'button'); canvas.setAttribute('aria-label', 'Play ' + c.title);
			canvas.after(padHost);
			const s = new SC.Session(canvas, { plain: true, get: () => ({ D: def, params: c.d === undefined ? { ...params(start.Difficulty) } : params(c.d) }), onEnd: tell, onState: x => { const on = x.mode === 'play'; box.classList.toggle('on', on); host.classList.toggle('dimmed', cards.some(k => k.s.mode === 'play')); if (on && !padHost.childElementCount) pads(padHost, e, () => s, c.v); else if (!on) padHost.textContent = ''; } });
			s.visible = false; SC.observe(s);
			SC.hookCanvas(canvas, () => s, () => s.play());
			open.addEventListener('click', () => { if (c.d !== undefined) { start.Difficulty = c.d; showDial(); remember(); refreshCode(); restage(false); } else choose(c.v); $('title').scrollIntoView(); });
			cards.push({ s }); host.append(box);
		}
	}
	$('byVariation').addEventListener('click', () => { compareBy = 'variation'; compare(); });
	$('byDial').addEventListener('click', () => { compareBy = 'dial'; compare(); });

	// ---- which page
	let lastScroll = 0;
	function route() {
		const [name, v] = decodeURIComponent(location.hash.slice(1)).split('-'), e = byName.get(name);
		if (!$('browse').hidden) lastScroll = window.scrollY;
		$('browse').hidden = !!e; $('check').hidden = !e;
		if (e) {
			drop(thumbs); $('cards').textContent = '';
			if (SC.active()) SC.active().watch();
			openCheck(e, e.variations.find(x => x.name === v) || null);
			window.scrollTo(0, 0);
		} else {
			drop(cards); if (stage) stage.watch();
			document.title = 'Skill check library';
			if (!thumbs.length) showCards();
			window.scrollTo(0, lastScroll);
		}
	}
	SC.input.changed = () => { if (heroEntry) $('heroHow').textContent = `${titleOf(heroEntry)}. ${howTo(heroEntry)}`; if (entry) $('how').textContent = howTo(entry, variation); };
	setHero(byName.get('SweepCircle'));
	window.addEventListener('hashchange', route);
	route();
	SC.run();
})(window.SC);
