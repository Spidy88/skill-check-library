// Drawing on a canvas, ported from SkillCheckPainter.h and SSkillCheckView.cpp. Everything is laid out in a 760 x 470
// space and scaled to fit. The rules never depend on any of this.
(function (SC) {
	'use strict';
	const { V, add, sub, mul, dot, norm, clamp, lerp, round, Btn } = SC;
	const TWO_PI = Math.PI * 2;
	const Canvas = SC.Canvas = V(760, 470), Field = SC.Field = V(230, 100), FieldSize = SC.FieldSize = 300;
	/** Turns clockwise from the top. */
	const Dir = SC.Dir = turns => V(Math.sin(turns * TWO_PI), -Math.cos(turns * TWO_PI));
	/** 1 fading to 0 over a time. */
	SC.Ease = (t, length) => clamp(1 - t / length, 0, 1);

	// ---- colours are [r, g, b, a], 0 to 255, as stored on screen
	const toLinear = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
	const toScreen = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * clamp(v, 0, 1) ** (1 / 2.4) - .055);
	/** FMath::Lerp of two FLinearColors. */
	SC.mix = (a, b, t) => [0, 1, 2].map(i => toScreen(lerp(toLinear(a[i]), toLinear(b[i]), t))).concat(lerp(a[3], b[3], t));
	/** FLinearColor(r, g, b, a) with the numbers Unreal uses, 0 to 1. */
	SC.linear = (r, g, b, a = 1) => [toScreen(r), toScreen(g), toScreen(b), a * 255];
	SC.luminance = c => .3 * toLinear(c[0]) + .59 * toLinear(c[1]) + .11 * toLinear(c[2]);
	const White = SC.White = [255, 255, 255, 255], Black = SC.Black = [0, 0, 0, 255];
	/** FName::NameToDisplayString: "bHoldToDraw" becomes "Hold To Draw". */
	SC.display = (name, isBool) => { let s = String(name); if (isBool && /^b[A-Z]/.test(s)) s = s.slice(1); return s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' '); };

	/** S: a theme from Unreal. W: the view, with Prompts, LastHit, LastMiss, LastTick, LastWarning, TickStrength and Since(time) in seconds. */
	SC.Painter = class {
		constructor(ctx, W, S, scale, offset) { this.ctx = ctx; this.W = W; this.S = S; this.Scale = scale; this.Offset = offset; this.Alpha = 1; ctx.lineJoin = 'round'; ctx.lineCap = 'butt'; }
		css(c, A = 1) { return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(c[3] / 255 * A * this.Alpha, 0, 1).toFixed(3)})`; }
		At(p) { return V(this.Offset.X + p.X * this.Scale, this.Offset.Y + p.Y * this.Scale); }
		Band(rank) { return rank === 0 ? this.S.Best : rank === 1 ? this.S.Good : this.S.Fair; }
		/** Unreal's draw order. Here later calls are simply on top. */
		Up() {}
		path(P, close) { const c = this.ctx; c.beginPath(); for (let i = 0; i < P.length; ++i) { const q = this.At(P[i]); if (i) c.lineTo(q.X, q.Y); else c.moveTo(q.X, q.Y); } if (close) c.closePath(); }
		Line(P, Color, Width, A = 1) {
			if (P.length < 2) return;
			this.path(P);
			this.ctx.strokeStyle = this.css(Color, A); this.ctx.lineWidth = Math.max(1, Width * this.Scale); this.ctx.stroke();
		}
		Arc(Center, Radius, From, To, Color, Width, A = 1) {
			if (Radius <= 0 || To === From) return;
			const c = this.ctx, q = this.At(Center), whole = Math.abs(To - From) >= 1;
			c.beginPath(); c.arc(q.X, q.Y, Radius * this.Scale, whole ? 0 : (From - .25) * TWO_PI, whole ? TWO_PI : (To - .25) * TWO_PI, !whole && To < From);
			c.strokeStyle = this.css(Color, A); c.lineWidth = Math.max(1, Width * this.Scale); c.stroke();
		}
		Circle(Center, Radius, Color, Width, A = 1) { this.Arc(Center, Radius, 0, 1, Color, Width, A); }
		GlowArc(Center, Radius, From, To, Color, Width, A = 1) {
			if (this.S.Glow > 0) for (let i = 3; i >= 1; --i) this.Arc(Center, Radius, From, To, Color, Width + i * 7, A * .07 * this.S.Glow);
			this.Arc(Center, Radius, From, To, Color, Width, A);
		}
		/** A filled shape. */
		Fill(P, Color, A = 1) { if (P.length < 3) return; this.path(P, true); const c = this.ctx; c.fillStyle = this.css(Color, A); c.fill(); if (A * Color[3] > 250) { c.strokeStyle = c.fillStyle; c.lineWidth = Math.max(.6, 1.2 * this.Scale); c.stroke(); } }
		Disc(Center, Radius, Color, A = 1) { if (Radius <= 0) return; const c = this.ctx, q = this.At(Center); c.beginPath(); c.arc(q.X, q.Y, (Radius + .6) * this.Scale, 0, TWO_PI); c.fillStyle = this.css(Color, A); c.fill(); }
		/** A thick line with rounded corners and ends. */
		Road(P, Color, Width) { this.ctx.lineCap = 'round'; this.Line(P, Color, Width); this.ctx.lineCap = 'butt'; }
		Halo(Center, Radius, Color, A = 1) { if (this.S.Glow > 0) for (let i = 1; i <= 5; ++i) this.Disc(Center, Radius * (1 + i * .22), Color, A * .055 * this.S.Glow); }
		Box(TopLeft, Size, Color, Radius = 6, A = 1, Edge = null, EdgeWidth = 0) {
			if (Size.X <= 0 || Size.Y <= 0) return;
			const c = this.ctx, q = this.At(TopLeft), s = this.Scale, w = Size.X * s, h = Size.Y * s, e = Edge ? EdgeWidth * s : 0;
			c.beginPath(); c.roundRect(q.X, q.Y, w, h, Math.min(Radius * s, w / 2, h / 2)); c.fillStyle = this.css(Color, A); c.fill();
			if (e > 0 && w > e && h > e) { c.beginPath(); c.roundRect(q.X + e / 2, q.Y + e / 2, w - e, h - e, Math.max(0, Math.min(Radius * s, w / 2, h / 2) - e / 2)); c.strokeStyle = this.css(Edge, A); c.lineWidth = e; c.stroke(); }
		}
		BoxAt(Center, Size, Color, Radius = 6, A = 1, Edge = null, EdgeWidth = 0) { this.Box(sub(Center, mul(Size, .5)), Size, Color, Radius, A, Edge, EdgeWidth); }
		/** Align: 0 left, .5 centre, 1 right. Y is the middle of the line. */
		Text(P, T, Size, Color, Align = .5, bBold = true, A = 1) {
			T = String(T);
			if (!T) return;
			const c = this.ctx, q = this.At(P);
			c.font = `${bBold ? 700 : 400} ${Math.max(1, Size * this.Scale).toFixed(1)}px ${SC.font}`;
			c.textAlign = Align < .25 ? 'left' : Align > .75 ? 'right' : 'center'; c.textBaseline = 'middle';
			c.fillStyle = this.css(Color, A); c.fillText(T, q.X, q.Y + Size * this.Scale * .05);
		}
		/** Width of a text in canvas units. */
		TextWidth(T, Size, bBold = true) { this.ctx.font = `${bBold ? 700 : 400} ${(Size * this.Scale).toFixed(1)}px ${SC.font}`; return this.ctx.measureText(T).width / this.Scale; }
		/** B is a direction button. */
		Arrow(Center, Size, B, Color, A = 1) {
			const F = Dir((B - Btn.Up) * .25), R = V(-F.Y, F.X), at = (a, b) => V(Center.X + F.X * Size * a + R.X * Size * b, Center.Y + F.Y * Size * a + R.Y * Size * b);
			this.Line([at(-.42, 0), at(.3, 0)], Color, Size * .17, A);
			this.Fill([at(.52, 0), at(.06, .36), at(.06, -.36)], Color, A);
		}
		Cross(C, Size, Color, Width, A = 1) { this.Line([V(C.X - Size, C.Y - Size), V(C.X + Size, C.Y + Size)], Color, Width, A); this.Line([V(C.X + Size, C.Y - Size), V(C.X - Size, C.Y + Size)], Color, Width, A); }
		Tick(C, Size, Color, Width) { this.Line([V(C.X - Size, C.Y), V(C.X - Size * .25, C.Y + Size * .7), V(C.X + Size, C.Y - Size * .7)], Color, Width); }
		PushClip(TopLeft, Size) { const c = this.ctx, q = this.At(TopLeft); c.save(); c.beginPath(); c.rect(q.X, q.Y, Size.X * this.Scale, Size.Y * this.Scale); c.clip(); }
		PopClip() { this.ctx.restore(); }

		Prompt(B) { return (this.W.Prompts[B] || '').toUpperCase(); }
		Key(Center, Label, bDown, bNext = true, Size = 1) {
			const S = this.S, wide = Math.max(54, 28 + Label.length * 13) * Size, high = 50 * Size, sink = bDown ? 5 * Size : 0, edge = bNext ? S.Accent : S.Fair, at = V(Center.X, Center.Y + sink);
			this.BoxAt(V(Center.X, Center.Y + 6 * Size), V(wide, high), S.Panel, 9 * Size, 1, edge, 1.5);
			this.BoxAt(at, V(wide, high), bDown ? S.Accent : S.Track, 9 * Size, 1, edge, 2);
			const contrast = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05), under = SC.luminance(S.Accent);
			const panel = bDown && contrast(SC.luminance(S.Panel), under) > contrast(SC.luminance(S.Text), under);
			this.Text(at, Label, 21 * Size, panel ? [S.Panel[0], S.Panel[1], S.Panel[2], 255] : S.Text, .5, true, bNext ? 1 : .55);
		}

		// ---- shared frame
		Pips(P, Count, Full, Color, bFromRight) { Count = Math.min(Count, 12); for (let i = 0; i < Count; ++i) { const at = V(P.X + (bFromRight ? -(Count - 1 - i) * 20 : i * 20), P.Y); if (i < Full) this.Disc(at, 6, Color); else this.Circle(at, 6, this.S.Fair, 1.6); } }
		Meter(TopLeft, Size, Value, Color) { this.Box(TopLeft, Size, this.S.Track, 99); if (Value > .004) this.Box(TopLeft, V(Math.max(Size.Y, Size.X * clamp(Value, 0, 1)), Size.Y), Color, 99); }
		Frame(Root, Check) {
			const S = this.S, D = Check.D, W = this.W;
			if (S.bShowPanel) this.Box(V(0, W.top), V(Canvas.X, Canvas.Y - W.top), S.Panel, S.CornerRadius, 1, S.PanelEdge, 1.5);
			if (S.bShowHeader && !W.plain) { this.Text(V(30, 36), D.DisplayName, 26, S.Text, 0); this.Text(V(30, 66), D.Instruction, 17, S.TextDim, 0, false); }
			if (Check.MissesAllowed > 0) { this.Text(V(30, 436), 'MISSES LEFT', 12, S.TextDim, 0); this.Pips(V(130, 436), Check.MissesAllowed, Check.GetMissesLeft(), S.Bad, false); }
			if (Root.GetWinsNeeded) { this.Text(V(730 - Math.min(12, Root.GetWinsNeeded()) * 20 - 10, 36), 'CHAIN', 12, S.TextDim, 1); this.Pips(V(730, 36), Root.GetWinsNeeded(), Root.Wins, S.Best, true); }
			if (Check.TimeLimit > 0) {
				const left = Check.GetTimeLeft() / Check.TimeLimit, short = left < .25;
				this.Meter(V(290, 433), V(180, 6), left, short ? S.Bad : S.Accent);
				this.Text(V(478, 436), Check.GetTimeLeft().toFixed(1), 14, short ? S.Bad : S.TextDim, 0);
			}
		}
		/** Bands from widest to narrowest, as [band, rank from the best]. */
		Ranked(Bands) { return [...Bands].sort((a, b) => b.Size - a.Size).map((b, i, all) => [b, all.length - 1 - i]); }
		FieldPoint(P) { return V(Field.X + P.X * FieldSize, Field.Y + P.Y * FieldSize); }
		Draw(Check) { const view = SC.views[Check.D.$]; if (view) view.call(this, Check, Check.D.View); }
	};
	/** How to draw each kind, by class name: function (I, View) with this = the painter. */
	SC.views = {};
	/** Adds methods to the painter. */
	SC.paint = methods => { for (const k of Object.keys(methods)) SC.Painter.prototype[k] = methods[k]; };
	SC.font = 'Roboto, "Segoe UI", system-ui, sans-serif';

	const Beside = new Set(['Targets', 'Reels', 'Parry', 'Juggle', 'TwoGauges', 'Pour', 'Landing', 'Chase', 'OddOne', 'Slice', 'Lob', 'Circuit', 'Switches', 'Untangle', 'GoStop']), Aside = new Set(['Pins', 'Lob']);

	/** Shows one check on one canvas, with the pops, shake and result banner around it. */
	SC.View = class {
		constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.Prompts = {}; this.plain = false; this.Style = null; this.now = 0; this.SetCheck(null); }
		Since(t) { return this.now - t; }
		SetCheck(check) {
			this.Root = check; this.Pops = []; this.Opened = this.now; this.TickStrength = 0;
			this.LastHit = this.LastMiss = this.LastTick = this.LastWarning = this.Ended = -9e9;
			if (check) check.listeners.push((k, g, s) => { if (this.Root === check) this.Notify(k, g, s); });
		}
		Notify(kind, grade, strength) {
			const S = this.Style, pop = (Text, Color) => { this.Pops = [{ Text, Color, Time: this.now }]; };
			if (kind === 'Hit') { this.LastHit = this.now; if (grade) pop(SC.display(grade).toUpperCase(), strength > .9 ? S.Best : strength > .45 ? S.Good : S.Fair); }
			else if (kind === 'Miss') { this.LastMiss = this.now; pop('MISS', S.Bad); }
			else if (kind === 'Tick') { this.LastTick = this.now; this.TickStrength = strength; }
			else if (kind === 'Warning') this.LastWarning = this.now;
			else if (kind === 'Passed' || kind === 'Failed') { this.Ended = this.now; this.Pops = []; }
		}
		/** Without a header, the empty strip it leaves is cut off. Chains count their wins there. */
		get top() { return this.plain && !(this.Root && this.Root.GetWinsNeeded) ? 48 : 0; }
		/** Where the 760 x 470 space lands on the canvas, in CSS pixels. */
		fit() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight, top = this.top, high = Canvas.Y - top, scale = Math.max(.01, Math.min(w / Canvas.X, h / high)); return { w, h, scale, offset: V((w - Canvas.X * scale) / 2, (h - high * scale) / 2 - top * scale) }; }
		/** Page position to play area, 0 to 1. */
		toPlay(clientX, clientY) { const r = this.canvas.getBoundingClientRect(), t = this.fit(); return V(((clientX - r.left - t.offset.X) / t.scale - Field.X) / FieldSize, ((clientY - r.top - t.offset.Y) / t.scale - Field.Y) / FieldSize); }
		draw(now) {
			this.now = now;
			const t = this.fit(), dpr = Math.min(3, window.devicePixelRatio || 1), pw = Math.round(t.w * dpr), ph = Math.round(t.h * dpr), ctx = this.ctx, S = this.Style;
			if (!pw || !ph) return;
			if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
			ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pw, ph);
			const Whole = this.Root, Check = Whole && Whole.GetActive();
			if (!Check || !S) return;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			const P = new SC.Painter(ctx, this, S, t.scale, V(t.offset.X, t.offset.Y)), ease = SC.Ease;
			const shake = ease(this.Since(this.LastMiss), .35);
			if (shake > 0) P.Offset.X += Math.sin(this.Since(this.LastMiss) * 62) * 9 * shake * shake * P.Scale * S.Motion;
			P.Frame(Whole, Check);
			P.Draw(Check);
			if (Whole.Phase === 'LeadIn' || Check.Phase === 'LeadIn') {
				const y = S.bShowPanel ? 82 : 60;
				P.Arc(V(716, y), 11, 0, clamp(Check.LeadInLeft / Math.max(.01, Check.D.LeadIn), 0, .9999), S.Accent, 4);
				P.Text(V(696, y), 'READY', 13, S.Accent, 1);
			}
			for (const pop of this.Pops) {
				const T = this.Since(pop.Time);
				if (T > .8) continue;
				const fade = clamp((.8 - T) * 3, 0, 1), view = Check.D.View, rise = T * 10 * S.Motion;
				const at = Aside.has(view) ? V(640, 112 - rise) : Beside.has(view) ? V(100, 220 - rise) : V(380, 108 - rise);
				P.BoxAt(at, V(40 + pop.Text.length * 17, 40), S.Panel, 20, fade, pop.Color, 2);
				P.Text(at, pop.Text, 24 + 7 * ease(T, .14) * S.Motion, pop.Color, .5, true, fade);
			}
			if (Whole.Phase === 'Finished' && Whole.Result.Outcome !== 'Cancelled') {
				const T = clamp(this.Since(this.Ended) / .18, 0, 1), passed = Whole.Result.Outcome === 'Passed', color = passed ? S.Best : S.Bad;
				P.Box(V(0, 196), V(760, 104), S.Panel, 0, T * .97);
				P.Box(V(380 - 380 * T, 194), V(760 * T, 3), color, 0); P.Box(V(380 - 380 * T, 299), V(760 * T, 3), color, 0);
				P.Text(V(380, 232), passed ? 'PASSED' : 'FAILED', 40, color, .5, true, T);
				P.Text(V(380, 274), passed ? `${SC.display(Whole.Result.Grade)}   ${round(Whole.Result.Score * 100)}%` : 'Try again', 18, S.TextDim, .5, false, T);
			}
		}
	};
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
