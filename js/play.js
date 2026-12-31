// Runs checks on the page: a Session is one canvas with one check, watched or played. Input goes to the one being played.
// Input arrives between frames, so the check is first run up to the moment of each press or move. That way the frame rate does not change what it hits.
(function (SC) {
	'use strict';
	const { V, Btn } = SC, sessions = new Set();
	const still = window.matchMedia('(prefers-reduced-motion: reduce)');
	let active = null;

	SC.look = null;
	SC.Session = class {
		/** options: get() returns { D, params }; onState(session); plain hides the name; ahead starts it part way in. */
		constructor(canvas, options) {
			this.canvas = canvas; this.o = options; this.mode = 'watch'; this.visible = true; this.wait = 0; this.round = ''; this.ended = 0; this.hover = false; this.clock = 0;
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
			this.clock = performance.now() / 1000;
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
		/** Runs the check up to a moment, in seconds on the clock of performance.now(). A moment already passed changes nothing. */
		runTo(time) {
			const dt = Math.min(.1, time - this.clock);
			if (!(dt > 0)) return;
			this.clock = time;
			if (this.visible && this.check.Phase !== 'Finished') this.check.Advance(dt);
		}
		/** now is for drawing; time is when the frame began, which is as far as the check may run. */
		tick(now, dt, time) {
			if (!this.visible) { this.clock = time; return; }
			// With reduced motion, thumbnails hold still until pointed at.
			if (this.mode === 'watch' && this.o.ahead && still.matches && !this.hover && this.drawn) { this.clock = time; return; }
			if (this.check.Phase !== 'Finished') this.runTo(time);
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
		const now = performance.now() / 1000, dt = last ? Math.min(.1, now - last) : 0, time = Math.min(ms / 1000, now);
		last = now;
		SC.input.poll(time);
		for (const s of sessions) { try { s.tick(now, dt, time); } catch (e) { sessions.delete(s); console.error(e); } }
		requestAnimationFrame(frame);
	}
	SC.run = () => requestAnimationFrame(frame);

	// ---- input
	const Keys = { Space: Btn.Primary, ShiftLeft: Btn.Secondary, ShiftRight: Btn.Secondary, KeyW: Btn.Up, ArrowUp: Btn.Up, KeyD: Btn.Right, ArrowRight: Btn.Right, KeyS: Btn.Down, ArrowDown: Btn.Down, KeyA: Btn.Left, ArrowLeft: Btn.Left };
	const Names = { keys: ['Space', 'Shift', 'W', 'D', 'S', 'A'], touch: ['Tap', 'B', '\u2191', '\u2192', '\u2193', '\u2190'], pad: ['A', 'B', 'Up', 'Right', 'Down', 'Left'] };
	const held = Array.from({ length: 6 }, () => new Set());
	let device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys', padWas = [], padTime = 0, stick = V(0, 0);

	const running = () => active && active.check.Phase !== 'Finished' ? active.check : null;
	/** After the result has been on screen a moment, any press starts again. */
	const again = () => { if (active && active.check.Phase === 'Finished' && performance.now() / 1000 - active.ended > 1.3) { active.start(); return true; } return false; };
	const setDevice = d => { if (d !== device) { device = d; for (const s of sessions) SC.input.prompts(s); if (SC.input.changed) SC.input.changed(); } };
	/** Runs the check being played up to when an event happened, before the event is passed to it. */
	const catchUp = e => { if (!active) return; const now = performance.now(), t = e ? e.timeStamp : now; active.runTo((t > 0 && t < now ? t : now) / 1000); };
	const steer = c => c.SetAxis(stick.X || stick.Y ? stick : V((held[3].size ? 1 : 0) - (held[5].size ? 1 : 0), (held[2].size ? 1 : 0) - (held[4].size ? 1 : 0)));
	const needsPointer = c => SC.usesPointer(c.GetActive().D), needsTyping = c => SC.usesTyping(c.GetActive().D);

	SC.input = {
		get device() { return device; },
		prompts(s) { s.view.Prompts = Names[device]; },
		reset(s) { held.forEach(h => h.clear()); stick = V(0, 0); if (s && document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); },
		/** Two keys may share a button; it is released when the last one is. e is the page event, which knows when it happened. */
		down(b, by, e) { if (!active) return; if (b === Btn.Primary && again()) return; catchUp(e); const c = running(); if (!c) return; held[b].add(by); if (held[b].size === 1) { c.Press(b); steer(c); } },
		up(b, by, e) { if (!held[b].delete(by) || held[b].size) return; catchUp(e); const c = running(); if (c) { c.Release(b); steer(c); } },
		type(text, e) { catchUp(e); const c = running(); if (c && needsTyping(c)) c.TypeCharacter(text); else if (!c) again(); },
		/** Gamepads send no events. They are read once per frame, and say when they last changed. */
		poll(time) {
			let pads = [];
			try { pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; } catch (e) { /* not allowed here */ }
			const pad = pads[0];
			if (pad && active) {
				if (pad.timestamp > 0 && pad.timestamp !== padTime) { padTime = pad.timestamp; active.runTo(Math.min(padTime / 1000, time)); }
				const when = { timeStamp: active.clock * 1000 };
				const now = [0, 1, 12, 15, 13, 14].map(i => !!(pad.buttons[i] && pad.buttons[i].pressed)), x = pad.axes[0] || 0, y = -(pad.axes[1] || 0);
				if (y > .6) now[2] = true; if (x > .6) now[3] = true; if (y < -.6) now[4] = true; if (x < -.6) now[5] = true;
				now.forEach((d, b) => { if (d !== !!padWas[b]) { if (d) { setDevice('pad'); this.down(b, 'pad', when); } else this.up(b, 'pad', when); } });
				padWas = now; stick = Math.hypot(x, y) > .15 ? V(x, y) : V(0, 0);
			}
			const c = running();
			if (c) steer(c);
		},
	};

	const writing = e => e.target instanceof Element && e.target.closest('textarea,select,input:not([type=range])');
	window.addEventListener('keydown', e => {
		if (!active || writing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.code === 'Escape') { active.watch(); e.preventDefault(); return; }
		if (e.code === 'Enter') { if (!e.repeat) active.start(); e.preventDefault(); return; }
		const c = running();
		if (c && needsTyping(c) && /^[a-z0-9 ]$/i.test(e.key)) { if (!e.repeat) SC.input.type(e.key, e); e.preventDefault(); return; }
		const b = Keys[e.code];
		if (b === undefined) return;
		e.preventDefault();
		if (!e.repeat) { setDevice('keys'); SC.input.down(b, e.code, e); }
	});
	window.addEventListener('keyup', e => { const b = Keys[e.code]; if (b !== undefined) SC.input.up(b, e.code, e); });
	window.addEventListener('blur', e => { for (let b = 0; b < 6; ++b) for (const by of [...held[b]]) SC.input.up(b, by, e); });

	const point = e => { catchUp(e); const c = running(); if (c && needsPointer(c)) c.SetPointer(active.view.toPlay(e.clientX, e.clientY)); };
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
			SC.input.down(e.button === 2 ? Btn.Secondary : Btn.Primary, 'p' + e.pointerId + e.button, e);
		});
		const lift = e => { point(e); for (const b of [0, 1]) for (const by of [...held[b]]) if (by.startsWith('p' + e.pointerId)) SC.input.up(b, by, e); };
		canvas.addEventListener('pointerup', lift);
		canvas.addEventListener('pointercancel', lift);
		canvas.addEventListener('click', () => { const s = session(); if (active !== s) onIdleClick(); });
		canvas.addEventListener('pointerenter', () => { session().hover = true; });
		canvas.addEventListener('pointerleave', () => { session().hover = false; });
	};
})(window.SC);
