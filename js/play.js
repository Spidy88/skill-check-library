// Runs checks on the page: a Session is one canvas with one check, watched or played. Input goes to the one being played.
(function (SC) {
	'use strict';
	const { V, Btn } = SC, sessions = new Set();
	const still = window.matchMedia('(prefers-reduced-motion: reduce)');
	let active = null;

	SC.look = null;
	SC.Session = class {
		/** options: get() returns { D, params }; onState(session); plain hides the name; ahead starts it part way in. */
		constructor(canvas, options) {
			this.canvas = canvas; this.o = options; this.mode = 'watch'; this.visible = true; this.wait = 0; this.round = ''; this.ended = 0; this.hover = false;
			this.view = new SC.View(canvas); this.view.plain = !!options.plain;
			sessions.add(this);
			this.start(options.ahead ? 1 + Math.random() * 2 : 0);
		}
		start(ahead = 0) {
			const { D, params } = this.o.get(), p = { ...params };
			if (this.mode === 'watch' && !p.Seed) p.Seed = 0;
			this.view.Style = SC.look; this.view.now = performance.now() / 1000;
			this.check = SC.create(D, p); this.view.SetCheck(this.check);
			this.check.SetAutoPlay(this.mode === 'watch');
			if (this.mode === 'play') this.check.listeners.push((k, g, s) => SC.sound.play(k, s));
			this.check.finished.push(R => { this.ended = performance.now() / 1000; this.wait = 1.6; if (this.o.onEnd && this.mode === 'play') this.o.onEnd(R); });
			this.check.Begin();
			const shape = `760 / ${470 - this.view.top}`;
			if (this.shape !== shape) this.canvas.style.aspectRatio = this.shape = shape;
			for (let t = 0; t < ahead && this.check.Phase !== 'Finished'; t += .1) this.check.Advance(.1);
			this.drawn = false;
			SC.input.prompts(this);
			if (this.o.onState) this.o.onState(this);
		}
		play() {
			if (active && active !== this) active.watch();
			this.mode = 'play'; active = this;
			SC.sound.wake(); SC.input.reset(this);
			this.canvas.classList.add('playing');
			this.start();
		}
		watch() {
			if (active === this) { active = null; SC.input.reset(null); }
			this.mode = 'watch'; this.canvas.classList.remove('playing');
			this.start();
		}
		tick(now, dt) {
			if (!this.visible) return;
			// With reduced motion, thumbnails hold still until pointed at.
			if (this.mode === 'watch' && this.o.ahead && still.matches && !this.hover && this.drawn) return;
			if (this.check.Phase !== 'Finished') this.check.Advance(dt);
			else if (this.mode === 'watch' && (this.wait -= dt) <= 0) this.start();
			this.view.Style = SC.look;
			this.view.draw(now);
			const round = (SC.look.CornerRadius * this.canvas.clientWidth / 760).toFixed(1) + 'px';
			if (this.round !== round) this.canvas.style.borderRadius = this.round = round;
			this.drawn = true;
		}
		redraw() { this.drawn = false; }
		remove() { if (active === this) { active = null; SC.input.reset(null); } sessions.delete(this); seen.unobserve(this.canvas); }
	};
	const seen = new IntersectionObserver(list => { for (const e of list) for (const s of sessions) if (s.canvas === e.target) s.visible = e.isIntersecting; }, { rootMargin: '80px' });
	SC.observe = s => seen.observe(s.canvas);
	SC.active = () => active;
	SC.redrawAll = () => { for (const s of sessions) s.redraw(); };

	let last = 0;
	function frame(ms) {
		const now = performance.now() / 1000, dt = last ? Math.min(.1, now - last) : 0;
		last = now;
		SC.input.poll();
		for (const s of sessions) { try { s.tick(now, dt); } catch (e) { sessions.delete(s); console.error(e); } }
		requestAnimationFrame(frame);
	}
	SC.run = () => requestAnimationFrame(frame);

	// ---- input
	const Keys = { Space: Btn.Primary, ShiftLeft: Btn.Secondary, ShiftRight: Btn.Secondary, KeyW: Btn.Up, ArrowUp: Btn.Up, KeyD: Btn.Right, ArrowRight: Btn.Right, KeyS: Btn.Down, ArrowDown: Btn.Down, KeyA: Btn.Left, ArrowLeft: Btn.Left };
	const Names = { keys: ['Space', 'Shift', 'W', 'D', 'S', 'A'], touch: ['Tap', 'B', '\u2191', '\u2192', '\u2193', '\u2190'], pad: ['A', 'B', 'Up', 'Right', 'Down', 'Left'] };
	const held = Array.from({ length: 6 }, () => new Set());
	let device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys', padWas = [], stick = V(0, 0);

	const running = () => active && active.check.Phase !== 'Finished' ? active.check : null;
	/** After the result has been on screen a moment, any press starts again. */
	const again = () => { if (active && active.check.Phase === 'Finished' && performance.now() / 1000 - active.ended > 1.3) { active.start(); return true; } return false; };
	const setDevice = d => { if (d !== device) { device = d; for (const s of sessions) SC.input.prompts(s); if (SC.input.changed) SC.input.changed(); } };
	const needsPointer = c => SC.usesPointer(c.GetActive().D), needsTyping = c => SC.usesTyping(c.GetActive().D);

	SC.input = {
		get device() { return device; },
		prompts(s) { s.view.Prompts = Names[device]; },
		reset(s) { held.forEach(h => h.clear()); stick = V(0, 0); if (s && document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); },
		/** Two keys may share a button; it is released when the last one is. */
		down(b, by) { if (!active) return; if (b === Btn.Primary && again()) return; const c = running(); if (!c) return; held[b].add(by); if (held[b].size === 1) c.Press(b); },
		up(b, by) { if (!held[b].delete(by) || held[b].size) return; const c = running(); if (c) c.Release(b); },
		type(text) { const c = running(); if (c && needsTyping(c)) c.TypeCharacter(text); else if (!c) again(); },
		poll() {
			let pads = [];
			try { pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; } catch (e) { /* not allowed here */ }
			const pad = pads[0];
			if (pad && active) {
				const now = [0, 1, 12, 15, 13, 14].map(i => !!(pad.buttons[i] && pad.buttons[i].pressed)), x = pad.axes[0] || 0, y = -(pad.axes[1] || 0);
				if (y > .6) now[2] = true; if (x > .6) now[3] = true; if (y < -.6) now[4] = true; if (x < -.6) now[5] = true;
				now.forEach((d, b) => { if (d !== !!padWas[b]) { if (d) { setDevice('pad'); this.down(b, 'pad'); } else this.up(b, 'pad'); } });
				padWas = now; stick = Math.hypot(x, y) > .15 ? V(x, y) : V(0, 0);
			}
			const c = running();
			if (c) c.SetAxis(stick.X || stick.Y ? stick : V((held[3].size ? 1 : 0) - (held[5].size ? 1 : 0), (held[2].size ? 1 : 0) - (held[4].size ? 1 : 0)));
		},
	};

	const writing = e => e.target instanceof Element && e.target.closest('textarea,select,input:not([type=range])');
	window.addEventListener('keydown', e => {
		if (!active || writing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.code === 'Escape') { active.watch(); e.preventDefault(); return; }
		if (e.code === 'Enter') { if (!e.repeat) active.start(); e.preventDefault(); return; }
		const c = running();
		if (c && needsTyping(c) && /^[a-z0-9 ]$/i.test(e.key)) { if (!e.repeat) c.TypeCharacter(e.key); e.preventDefault(); return; }
		const b = Keys[e.code];
		if (b === undefined) return;
		e.preventDefault();
		if (!e.repeat) { setDevice('keys'); SC.input.down(b, e.code); }
	});
	window.addEventListener('keyup', e => { const b = Keys[e.code]; if (b !== undefined) SC.input.up(b, e.code); });
	window.addEventListener('blur', () => { for (let b = 0; b < 6; ++b) for (const by of [...held[b]]) SC.input.up(b, by); });

	const point = e => { const c = running(); if (c && needsPointer(c)) c.SetPointer(active.view.toPlay(e.clientX, e.clientY)); };
	window.addEventListener('pointermove', e => { if (active && (e.pointerType === 'mouse' || active.canvas === e.target)) point(e); });
	/** Where moving and pressing are separate things, a finger only moves and the button below presses. */
	const Apart = SC.Apart = new Set(['Heat']);
	SC.hookCanvas = (canvas, session, onIdleClick) => {
		canvas.addEventListener('contextmenu', e => { if (active === session()) e.preventDefault(); });
		canvas.addEventListener('pointerdown', e => {
			const s = session();
			if (active !== s) return;
			e.preventDefault();
			SC.sound.wake();
			const touch = e.pointerType !== 'mouse';
			if (touch) setDevice('touch'); else if (device === 'touch') setDevice('keys');
			if (again()) { s.skipClick = true; return; }
			try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* already gone */ }
			point(e);
			const c = running();
			if (touch && c && needsPointer(c) && Apart.has(c.GetActive().D.View)) return;
			SC.input.down(e.button === 2 ? Btn.Secondary : Btn.Primary, 'p' + e.pointerId + e.button);
		});
		const lift = e => { point(e); for (const b of [0, 1]) for (const by of [...held[b]]) if (by.startsWith('p' + e.pointerId)) SC.input.up(b, by); };
		canvas.addEventListener('pointerup', lift);
		canvas.addEventListener('pointercancel', lift);
		canvas.addEventListener('click', () => { const s = session(); if (active !== s) onIdleClick(); });
		canvas.addEventListener('pointerenter', () => { session().hover = true; });
		canvas.addEventListener('pointerleave', () => { session().hover = false; });
	};
})(window.SC);
