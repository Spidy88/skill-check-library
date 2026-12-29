// Drawing for Timing, Reaction, Notes, Control, Effort, Sequence, Search and Aim, ported from SSkillCheckView.cpp.
// Within one layer Unreal draws boxes, then text, then lines, then filled shapes, whatever the order of the calls. Where
// that shows (a ring around a disc of the same size), the calls here are in the order Unreal ends up drawing them.
(function (SC) {
	'use strict';
	const { V, f, clamp, lerp, round, frac, Btn, Dir, Ease, Field, FieldSize } = SC;
	const TWO_PI = Math.PI * 2, { min, max, sin, cos, floor, trunc } = Math;
	/** O + FV(x, y) */
	const off = (O, x, y) => V(O.X + x, O.Y + y);
	/** O + N * r */
	const out = (O, N, r) => V(O.X + N.X * r, O.Y + N.Y * r);
	/** O + A * a + B * b */
	const both = (O, A, a, B, b) => V(O.X + A.X * a + B.X * b, O.Y + A.Y * a + B.Y * b);
	const Ends = [0, 1], Wraps = [0, -1, 1], NoWraps = [0], Sides = [-1, 1], LeftRight = [Btn.Left, Btn.Right];
	const SwingLabels = ['POWER', 'ACCURACY'], HeatWords = ['COLD', 'COOL', 'WARM', 'HOT', 'RIGHT HERE'];
	const Two = [Btn.Left, Btn.Right], Three = [Btn.Left, Btn.Down, Btn.Right], Four = [Btn.Left, Btn.Down, Btn.Up, Btn.Right];
	/** USkillCheckNotes::LaneButton */
	const LaneButton = (Lane, LaneCount) => {
		if (LaneCount <= 1) return Btn.Primary;
		Lane = clamp(Lane, 0, min(LaneCount, 4) - 1);
		return LaneCount === 2 ? Two[Lane] : LaneCount === 3 ? Three[Lane] : Four[Lane];
	};
	const SwingTurn = v => lerp(-.31, .31, v), BalanceTurn = v => lerp(-.17, .17, v), GaugeTurn = v => lerp(-.34, .34, v);

	SC.paint({
		// ---- timing
		Bar(I, bCross) {
			const S = this.S, D = I.D, O = V(60, 232), L = 640, H = 40;
			this.Box(O, V(L, H), S.Track, 9);
			const Next = I.GetNextTarget(), Bands = this.Ranked(D.Bands), wraps = D.AtTheEnd === 'Wrap' ? Wraps : NoWraps;
			for (let t = 0; t < I.Targets.length; ++t) {
				const T = I.Targets[t];
				const A = T.bDone ? .25 : Next !== -1 && t !== Next && !T.bDecoy ? .45 : 1;
				for (const [B, Rank] of Bands) {
					const Half = B.Size * I.TargetScale * T.SizeScale * .5;
					// On a loop, a target over the seam shows at both ends.
					for (const Wrap of wraps) {
						const X0 = clamp(T.Center + Wrap - Half, 0, 1), X1 = clamp(T.Center + Wrap + Half, 0, 1);
						if (X1 <= X0) continue;
						const Grow = Rank === 0 && !T.bDecoy ? 5 : 0;
						this.Box(off(O, X0 * L, -Grow), V((X1 - X0) * L, H + Grow * 2), T.bDecoy ? S.Bad : this.Band(Rank), 4, A * (T.bDecoy ? .55 : 1));
					}
				}
				if (T.bDecoy) this.Cross(off(O, T.Center * L, H * .5), 8, S.Text, 3);
				if (T.bDone) this.Tick(off(O, T.Center * L, H * .5), 9, S.Best, 4);
				if (bCross) {
					const P = off(O, T.Center * L, H + 14);
					this.Fill([off(P, 0, -11), off(P, 11, 8), off(P, -11, 8)], S.Accent);
				}
			}
			const Wide = max(5, D.MarkerSize * L), M = off(O, I.Marker * L, H * .5);
			if (I.MarkerAlpha > .01) {
				if (S.Glow > 0) for (let i = 3; i >= 1; --i) this.BoxAt(M, V(Wide + i * 9, H + 20 + i * 9), S.Marker, 99, .07 * S.Glow * I.MarkerAlpha);
				this.BoxAt(M, V(Wide, H + 24), S.Marker, 3, I.MarkerAlpha);
				if (bCross) this.Fill([off(M, 0, -H * .5 - 9), off(M, -11, -H * .5 - 28), off(M, 11, -H * .5 - 28)], S.Marker);
			}
			this.Key(V(380, 354), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			if (I.HitsNeeded > 1) this.Pips(V(730, 436), I.HitsNeeded, I.Result.Hits, S.Best, true);
		},

		CircleTrack(I) {
			const S = this.S, D = I.D, O = V(380, 252), R = 122, Wd = 24;
			const bWhole = D.TrackEnd - D.TrackStart >= 1;
			if (bWhole) this.Circle(O, R, S.Track, Wd); else this.Arc(O, R, D.TrackStart, D.TrackEnd, S.Track, Wd);
			const Next = I.GetNextTarget(), Bands = this.Ranked(D.Bands);
			for (let t = 0; t < I.Targets.length; ++t) for (const [B, Rank] of Bands) {
				const T = I.Targets[t];
				const A = T.bDone ? .25 : Next !== -1 && t !== Next && !T.bDecoy ? .35 : 1;
				const Half = B.Size * I.TargetScale * T.SizeScale * .5;
				const Color = T.bDecoy ? S.Bad : this.Band(Rank);
				if (Rank === 0 && !T.bDecoy) this.GlowArc(O, R, T.Center - Half, T.Center + Half, Color, Wd + 8, A); else this.Arc(O, R, T.Center - Half, T.Center + Half, Color, Wd, A);
			}
			for (const T of I.Targets) { if (T.bDecoy) this.Cross(out(O, Dir(T.Center), R), 8, S.Text, 3); if (T.bDone) this.Tick(out(O, Dir(T.Center), R), 9, S.Best, 4); }
			const N = Dir(I.Marker);
			if (S.Glow > 0) this.Line([out(O, N, R - 24), out(O, N, R + 24)], S.Marker, 18, .16 * S.Glow * I.MarkerAlpha);
			this.Line([out(O, N, R - 26), out(O, N, R + 26)], S.Marker, max(5, D.MarkerSize * R * TWO_PI), I.MarkerAlpha);
			this.Key(O, this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			if (I.HitsNeeded > 1) this.Pips(V(730, 436), I.HitsNeeded, I.Result.Hits, S.Best, true);
		},

		ShrinkingRing(I) {
			const S = this.S, D = I.D, O = V(380, 252), Out_ = 150, In = 52;
			// Drawn from where the target rests, so a moving one is seen to move.
			const Goal = I.Targets.length ? max(.05, I.Targets[0].Home) : .8, Now = I.Targets.length ? I.Targets[0].Center : Goal;
			const Radius = M => max(4, Out_ - (Out_ - In) * M / Goal);
			for (const [B, Rank] of this.Ranked(D.Bands)) {
				const Half = B.Size * I.TargetScale * .5;
				const R0 = Radius(Now + Half), R1 = Radius(Now - Half);
				this.Circle(O, (R0 + R1) * .5, this.Band(Rank), R1 - R0, Rank === 0 ? .85 : .35);
			}
			this.Key(O, this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), true, .92);
			this.GlowArc(O, Radius(I.Marker), 0, 1, S.Marker, 6, I.MarkerAlpha);
			if (I.HitsNeeded > 1) this.Pips(V(730, 436), I.HitsNeeded, I.Result.Hits, S.Best, true);
		},

		Charge(I) {
			const S = this.S, D = I.D, O = V(330, 106), H = 270, Wd = 74;
			this.Box(O, V(Wd, H), S.Track, 14);
			if (I.Marker > .003) this.Box(off(O, 0, H * (1 - I.Marker)), V(Wd, H * I.Marker), S.Accent, 14, .75);
			const Bands = this.Ranked(D.Bands);
			for (const T of I.Targets) for (const [B, Rank] of Bands) {
				const Half = B.Size * I.TargetScale * T.SizeScale * .5, Y0 = H * (1 - min(1, T.Center + Half)), Y1 = H * (1 - max(0, T.Center - Half));
				this.Box(off(O, -7, Y0), V(Wd + 14, Y1 - Y0), this.Band(Rank), 5, Rank === 0 ? .9 : .55);
			}
			const M = off(O, 0, H * (1 - I.Marker));
			this.Line([off(M, -16, 0), off(M, Wd + 16, 0)], S.Marker, 5, I.MarkerAlpha);
			this.Key(V(494, 240), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(494, 292), I.IsHeld(Btn.Primary) ? 'RELEASE IN THE TARGET' : 'HOLD', 14, S.TextDim);
			if (I.HitsNeeded > 1) this.Pips(V(730, 436), I.HitsNeeded, I.Result.Hits, S.Best, true);
		},

		Swing(I) {
			const S = this.S, D = I.D, O = V(380, 292), R = 168, Turn = SwingTurn;
			this.Arc(O, R, Turn(0), Turn(1), S.Track, 34);
			const Next = I.GetNextTarget(), Bands = this.Ranked(D.Bands);
			for (let t = 0; t < I.Targets.length; ++t) {
				const T = I.Targets[t];
				const A = T.bDone ? .3 : Next === -1 || t === Next ? 1 : .4;
				for (const [B, Rank] of Bands) { const Half = B.Size * I.TargetScale * T.SizeScale * .5; this.Arc(O, R, Turn(T.Center - Half), Turn(T.Center + Half), this.Band(Rank), Rank === 0 ? 42 : 34, A); }
				if (I.Targets.length === 2) this.Text(off(out(O, Dir(Turn(T.Center)), R + 40), t ? -26 : 26, 0), SwingLabels[t], 14, A > .5 ? S.Text : S.TextDim);
				if (T.bDone) this.Tick(out(O, Dir(Turn(T.Center)), R), 9, S.Best, 5);
			}
			const N = Dir(Turn(I.Marker));
			this.Line([out(O, N, 34), out(O, N, R + 24)], S.Marker, 6, I.MarkerAlpha);
			this.Key(O, this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(off(O, 0, 54), !I.bMoving ? 'START' : Next === 1 ? 'SET ACCURACY' : 'SET POWER', 14, S.TextDim);
		},

		// ---- reaction
		Signal(I) {
			const S = this.S, O = V(380, 232), bRunning = I.Phase === 'Running';
			if (I.bSignal && bRunning) {
				// Shape, size and word change as well as colour.
				this.Halo(O, 96, S.Best, 1.6);
				this.Disc(O, 96, S.Best);
				for (let k = 0; k < 12; ++k) { const N = Dir(k / 12); this.Line([out(O, N, 108), out(O, N, 128)], S.Best, 7); }
				this.Text(O, 'NOW!', 44, S.Panel);
			} else if (I.bFeint && bRunning) {
				this.BoxAt(O, V(130, 130), S.Bad, 10, .85);
				this.Cross(O, 26, S.Text, 9);
			} else {
				this.Disc(O, 78, S.Track);
				this.Circle(O, 78, S.Fair, 3);
				this.Text(O, bRunning ? 'WAIT' : 'READY', 28, S.TextDim);
			}
			this.Key(V(380, 378), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			if (I.LastReaction > 0) this.Text(V(730, 436), `${round(I.LastReaction * 1000)} ms`, 18, S.Text, 1);
		},

		// ---- notes
		Notes(I) {
			const S = this.S, D = I.D, LaneW = 82, Top = 92, LineY = 352;
			const X0 = 380 - D.Lanes * LaneW * .5;
			for (let l = 0; l < D.Lanes; ++l) {
				const B = LaneButton(l, D.Lanes), C0 = V(X0 + (l + .5) * LaneW, LineY);
				this.Box(V(X0 + l * LaneW + 3, Top), V(LaneW - 6, LineY - Top + 38), S.Track, 10, I.IsHeld(B) ? .95 : .55);
				this.BoxAt(C0, V(LaneW - 12, 46), S.Panel, 10, .7, I.IsHeld(B) ? S.Marker : S.Best, 2.5);
				if (D.Lanes > 1) this.Arrow(C0, 24, B, S.TextDim, .8);
			}
			for (const N of I.Notes) {
				if ((N.bJudged && N.bHit) || N.Position < 0 || N.Position > 1.13) continue;
				const Y = lerp(Top + 16, LineY, N.Position);
				const P = V(X0 + (N.Lane + .5) * LaneW, Y);
				const A = clamp(N.Position * 8, 0, 1) * (N.bJudged ? .3 : 1);
				this.BoxAt(P, V(LaneW - 18, 38), N.bJudged ? S.Bad : S.Accent, 9, A);
			}
			for (const N of I.Notes) {
				if (N.bJudged || N.Position < .06 || N.Position > 1.13) continue;
				const P = V(X0 + (N.Lane + .5) * LaneW, lerp(Top + 16, LineY, N.Position));
				if (D.Lanes > 1) this.Arrow(P, 24, LaneButton(N.Lane, D.Lanes), S.Marker); else this.Disc(P, 7, S.Marker);
			}
			this.Meter(V(560, 433), V(170, 6), I.GetProgress(), S.Best);
		},

		// ---- control
		Balance(I) {
			const S = this.S, O = V(380, 366), R = 228, Turn = BalanceTurn;
			this.Arc(O, R, Turn(0), Turn(1), S.Track, 22);
			this.Arc(O, R, Turn(max(0, I.Zone - I.ZoneSize * .5)), Turn(min(1, I.Zone + I.ZoneSize * .5)), S.Best, 22, I.bInZone ? 1 : .55);
			// The ends are a fall.
			if (I.D.bFailAtEnds) for (const E of Ends) this.Cross(out(O, Dir(Turn(E)), R + 26), 7, S.Bad, 3.5);
			const N = Dir(Turn(I.Value)), Tip = out(O, N, R - 14);
			this.Line([O, out(O, N, R - 20)], S.Marker, 7);
			this.Halo(Tip, 13, I.bInZone ? S.Best : S.Bad);
			this.Disc(Tip, 13, I.bInZone ? S.Best : S.Bad);
			this.Disc(O, 11, S.Marker);
			this.Key(V(250, 356), this.Prompt(Btn.Left), I.Axis.X < -.2, true, .85);
			this.Key(V(510, 356), this.Prompt(Btn.Right), I.Axis.X > .2, true, .85);
			this.Meter(V(290, 433), V(180, 9), I.Progress, S.Best);
		},

		Fishing(I) {
			const S = this.S, O = V(330, 100), H = 290, Wd = 66;
			this.Box(O, V(Wd, H), S.Track, 14);
			const Lo = clamp(I.Value - I.ZoneSize * .5, 0, 1), Hi = clamp(I.Value + I.ZoneSize * .5, 0, 1);
			this.Box(off(O, 5, H * (1 - Hi)), V(Wd - 10, H * (Hi - Lo)), I.bInZone ? S.Best : S.Good, 10, .8);
			const F = off(O, Wd * .5, H * (1 - I.Zone)), Body = [];
			for (let k = 0; k < 28; ++k) Body.push(off(F, cos(k / 28 * TWO_PI) * 18, sin(k / 28 * TWO_PI) * 10));
			this.Fill(Body, S.Marker);
			this.Fill([off(F, 14, 0), off(F, 29, -11), off(F, 29, 11)], S.Marker);
			this.Disc(off(F, -9, -2), 2.4, S.Panel);
			// The catch meter.
			this.Box(off(O, Wd + 14, 0), V(16, H), S.Track, 8);
			this.Box(off(O, Wd + 14, H * (1 - I.Progress)), V(16, H * I.Progress), I.Progress < .2 ? S.Bad : S.Best, 8);
			this.Key(V(520, 240), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(520, 292), 'HOLD TO LIFT', 14, S.TextDim);
		},

		Tension(I) {
			const S = this.S, D = I.D;
			const Color = I.Strain > .02 ? S.Bad : I.bInZone ? S.Best : S.Good;
			// The line, from the hand to the catch. It sags when slack and hums when tight.
			const A = V(90, 176), B = V(lerp(670, 250, I.Progress), 176), P = [];
			for (let k = 0; k <= 40; ++k) {
				const T = k / 40;
				P.push(V(lerp(A.X, B.X, T), 176 + sin(T * Math.PI) * (46 * (1 - I.Value) * (1 - I.Value) + sin(I.Elapsed * 90 + T * 20) * 7 * I.Strain * S.Motion)));
			}
			this.Line(P, Color, 4);
			this.Disc(A, 13, S.Marker);
			const Pull = off(B, I.bSurging ? sin(I.Elapsed * 60) * 5 * S.Motion : 0, 0);
			this.Fill([off(Pull, -22, 0), off(Pull, 0, -14), off(Pull, 24, 0), off(Pull, 0, 14)], S.Accent);
			if (I.bSurgeComing || I.bSurging) this.Text(off(Pull, 0, -38), I.bSurging ? 'LET GO!' : 'EASE OFF!', 19, S.Bad);
			const O = V(90, 254), L = 580, H = 38;
			this.Box(O, V(L, H), S.Track, 9);
			const Z0 = clamp(I.Zone - I.ZoneSize * .5, 0, 1), Z1 = clamp(min(I.Zone + I.ZoneSize * .5, D.StrainAbove), 0, 1);
			this.Box(off(O, Z0 * L, 0), V((Z1 - Z0) * L, H), S.Best, 6, .4);
			if (D.StrainAbove < 1) this.Box(off(O, D.StrainAbove * L, 0), V((1 - D.StrainAbove) * L, H), S.Bad, 6, .75);
			this.BoxAt(off(O, I.Value * L, H * .5), V(8, H + 22), S.Marker, 4);
			if (I.Strain > .01) this.Meter(V(O.X + D.StrainAbove * L - 60, O.Y + H + 14), V(147, 8), I.Strain, S.Bad);
			this.Key(V(380, 360), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(470, 360), 'HOLD TO PULL', 14, S.TextDim, 0);
			this.Meter(V(290, 433), V(180, 9), I.Progress, S.Best);
		},

		Gauge(I) {
			const S = this.S, D = I.D, O = V(380, 266), R = 140, Turn = GaugeTurn;
			this.Arc(O, R, Turn(0), Turn(1), S.Track, 24);
			const Red = min(1, D.StrainAbove);
			this.Arc(O, R, Turn(max(0, I.Zone - I.ZoneSize * .5)), Turn(min(Red, I.Zone + I.ZoneSize * .5)), S.Best, 24, I.bInZone ? 1 : .6);
			if (Red < 1) this.Arc(O, R, Turn(Red), Turn(1), S.Bad, 24);
			for (let k = 0; k <= 10; ++k) { const M = Dir(Turn(k / 10)); this.Line([out(O, M, R - 22), out(O, M, R - (k % 5 ? 30 : 38))], S.TextDim, 2.5); }
			const N = Dir(Turn(I.Value)), Side = V(-N.Y, N.X);
			const Rattle = I.Strain * sin(I.Elapsed * 80) * 3 * S.Motion;
			this.Fill([both(O, N, R - 10, Side, Rattle), both(O, Side, 8, N, -12), both(O, Side, -8, N, -12)], I.Strain > .02 ? S.Bad : S.Marker);
			this.Disc(O, 13, S.Marker);
			if (I.Strain > .01) { this.Text(off(O, 0, 52), 'TOO HIGH', 16, S.Bad); this.Meter(off(O, -60, 70), V(120, 8), I.Strain, S.Bad); }
			this.Key(V(380, 378), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Meter(V(290, 433), V(180, 9), I.Progress, S.Best);
		},

		// ---- effort
		Effort(I) {
			const S = this.S, Style = I.D.Style;
			if (Style === 'Alternate') {
				this.Meter(V(130, 150), V(500, 34), I.Progress, S.Best);
				for (const B of LeftRight) {
					const bNext = I.NextButton === B, P = V(B === Btn.Left ? 300 : 460, 290);
					if (bNext) this.Halo(P, 46, S.Accent);
					this.Key(P, this.Prompt(B), I.IsHeld(B), bNext, bNext ? 1.55 : 1.3);
				}
				return;
			}
			const O = V(380, 250), R = 128;
			this.Circle(O, R, S.Track, 24);
			if (I.Progress > .003) this.GlowArc(O, R, 0, I.Progress, S.Best, 24);
			if (Style === 'Rhythm') {
				// A ring closes on the key once a beat.
				const Soon = 1 - I.BeatPhase;
				this.Circle(O, 58, S.Best, 7, .8);
				this.Circle(O, 58 + Soon * 52, S.Marker, 5, clamp(1.2 - Soon, .15, 1));
				this.Key(O, this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), true, .95);
				return;
			}
			const Punch = Ease(I.SincePress, .12);
			if (Punch > 0) this.Halo(O, 52 + 14 * Punch, S.Accent, Punch);
			this.Key(O, this.Prompt(Btn.Primary), Punch > .35, true, 1.35 + .1 * Punch * S.Motion);
			this.Text(V(380, 404), `${floor(f(I.Progress * 100))}%`, 19, S.Text);
		},

		// ---- sequence
		Sequence(I) {
			const S = this.S, D = I.D, N = I.Shown.length;
			const Step = min(86, 660 / max(1, N)), Size = Step * .84;
			const First = V(380 - (N - 1) * Step * .5, 240);
			const bEnding = I.Phase === 'Finished' && I.Result.Outcome === 'Passed';
			for (let k = 0; k < N; ++k) {
				const P = off(First, k * Step, 0);
				const bDone = k < I.Entered || bEnding, bNow = k === I.Entered && !I.bShowing && !bEnding && I.Phase === 'Running';
				this.BoxAt(P, V(Size, Size), bDone ? S.Best : S.Track, 12, bDone ? .9 : 1, bNow ? S.Accent : S.Fair, bNow ? 4 : 1.2);
				if (I.IsStepVisible(k) || bDone) this.Arrow(P, Size * .52, D.bOpposite && bDone ? I.GetAnswer(k) : I.Shown[k], bDone ? S.Panel : S.Marker);
				else this.Text(P, '?', Size * .46, S.TextDim);
			}
			if (I.bShowing) this.Text(V(380, 168), 'REMEMBER', 21, S.Accent);
			else if (D.bOpposite) this.Text(V(380, 168), 'PRESS THE OPPOSITE', 21, S.Bad);
			if (D.SecondsPerPress > 0 && !I.bShowing) this.Meter(V(290, 326), V(180, 9), I.PressTimeLeft, I.PressTimeLeft < .3 ? S.Bad : S.Accent);
		},

		Pads(I) {
			const S = this.S, D = I.D, O = V(380, 246);
			for (let k = 0; k < 4; ++k) {
				const B = Btn.Up + k, P = out(O, Dir(k * .25), 86);
				const bLit = I.bShowing ? I.Lit >= 0 && I.Shown[I.Lit] === B : I.IsHeld(B);
				const Color = I.bShowing ? S.Accent : S.Best;
				if (bLit) this.Halo(P, 54, Color, 1.4);
				this.BoxAt(P, V(96, 96), bLit ? Color : S.Track, 20, 1, bLit ? S.Marker : S.Fair, bLit ? 3 : 1.5);
				this.Arrow(P, 44, B, bLit ? S.Panel : S.TextDim);
			}
			this.Text(V(170, 246), I.bShowing ? 'WATCH' : D.bOpposite ? 'OPPOSITE' : 'YOUR TURN', 23, I.bShowing ? S.Accent : D.bOpposite ? S.Bad : S.Best);
			const N = I.Shown.length;
			for (let k = 0; k < N; ++k) { const P = V(590 - (N - 1) * 11 + k * 22, 246); if (k < I.Entered) this.Disc(P, 7, S.Best); else this.Circle(P, 7, S.Fair, 2); }
			this.Text(V(730, 436), `ROUND ${min(I.Round + 1, D.Rounds)} OF ${D.Rounds}`, 14, S.TextDim, 1);
		},

		// ---- search
		Lockpick(I) {
			const S = this.S, O = V(380, 262), R = 104;
			const Shake = I.Strain * sin(I.Elapsed * 95) * .012 * S.Motion;
			this.Disc(O, R, S.Track);
			this.Circle(O, R, S.Fair, 5);
			// How far the lock has turned, and how hard the pick is being forced.
			if (I.Turn > .005) this.GlowArc(O, R + 14, 0, I.Turn * .25, S.Best, 9);
			if (I.Strain > .01) this.Arc(O, R + 14, .5, .5 + I.Strain * .5, S.Bad, 9);
			const T = I.Turn * .25 + Shake;
			this.Circle(O, 60, S.Fair, 2);
			this.Disc(O, 60, S.Panel);
			const Along = Dir(T), Side = V(-Along.Y, Along.X);
			this.Disc(out(O, Along, 14), 16, S.Marker);
			this.Fill([both(O, Along, 14, Side, 9), both(O, Along, -38, Side, 15), both(O, Along, -38, Side, -15), both(O, Along, 14, Side, -9)], S.Marker);
			const Pick = Dir(lerp(-.25, .25, I.Position.X) + Shake);
			this.Line([out(O, Pick, 12), out(O, Pick, R + 62)], S.Good, 7);
			this.Line([out(O, Pick, R + 62), out(O, Pick, R + 92)], S.Accent, 15);
			this.Key(V(160, 330), this.Prompt(Btn.Left), I.Axis.X < -.2, true, .8);
			this.Key(V(228, 330), this.Prompt(Btn.Right), I.Axis.X > .2, true, .8);
			this.Text(V(194, 372), 'MOVE PICK', 13, S.TextDim);
			this.Key(V(580, 330), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), true, .8);
			this.Text(V(580, 372), 'HOLD TO TURN', 13, S.TextDim);
			if (I.D.Stages > 1) this.Pips(V(730, 436), I.D.Stages, I.Stage, S.Best, true);
		},

		Dial(I) {
			const S = this.S, W = this.W, O = V(380, 256), R = 126;
			this.Disc(O, R + 14, S.Track);
			for (let k = 0; k < 40; ++k) {
				const N = Dir(k / 40 - I.Position.X);
				this.Line([out(O, N, R + 6), out(O, N, R - (k % 5 ? 6 : 14))], k % 5 ? S.TextDim : S.Text, k % 5 ? 2 : 3.2);
				if (k % 5 === 0) this.Text(out(O, N, R - 29), trunc(k * 100 / 40), 14, S.Text);
			}
			this.Circle(O, 62, S.Fair, 2.5);
			this.Disc(O, 62, S.Panel);
			this.Text(O, String(trunc(I.Position.X * 100) % 100).padStart(2, '0'), 42, S.Text);
			this.Fill([off(O, 0, -R + 2), off(O, -12, -R - 26), off(O, 12, -R - 26)], S.Accent);
			// The click you would feel, drawn for anyone who cannot hear or feel it.
			const Click = Ease(W.Since(W.LastTick), .22) * W.TickStrength;
			for (let k = 0; k < 5; ++k) for (const Sd of Sides) {
				const High = 14 + k * 11;
				this.BoxAt(off(O, Sd * (R + 44 + k * 15), 0), V(8, High), Click > k * .19 + .02 ? (k > 3 ? S.Best : S.Good) : S.Track, 4);
			}
			this.Text(V(606, 312), 'CLICK', 13, S.TextDim);
			this.Key(V(140, 378), this.Prompt(Btn.Left), I.Axis.X < -.2, true, .75);
			this.Key(V(202, 378), this.Prompt(Btn.Right), I.Axis.X > .2, true, .75);
			this.Key(V(586, 378), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), true, .75);
			this.Pips(V(730, 436), I.D.Stages, I.Stage, S.Best, true);
		},

		Reticle(P, bDown) {
			const S = this.S, R = bDown ? 9 : 13;
			this.Circle(P, R, S.Panel, 6, .8);
			this.Circle(P, R, S.Marker, 2.6);
			this.Disc(P, 2.4, S.Marker);
		},

		Heat(I) {
			const S = this.S;
			this.Box(Field, V(FieldSize, FieldSize), S.Track, 14);
			for (let x = 1; x < 8; ++x) for (let y = 1; y < 8; ++y) this.Disc(off(Field, x * FieldSize / 8, y * FieldSize / 8), 1.7, S.TextDim, .5);
			const H = I.Closeness;
			const Warm = H < .5 ? SC.mix(S.Accent, S.Good, H * 2) : SC.mix(S.Good, S.Bad, H * 2 - 1);
			const P = this.FieldPoint(I.Position);
			const Pulse = .5 + .5 * sin(I.Elapsed * (3 + H * 16));
			for (let k = 4; k >= 1; --k) this.Disc(P, 13 + k * (3 + H * 5) + Pulse * 4 * H * S.Motion, Warm, .10 + .06 * H);
			for (const Guess of I.Guesses) this.Cross(this.FieldPoint(Guess), 7, S.TextDim, 3);
			this.Reticle(P, I.IsHeld(Btn.Primary));
			this.Text(V(128, 226), HeatWords[H >= 1 ? 4 : H > .8 ? 3 : H > .5 ? 2 : H > .2 ? 1 : 0], H >= 1 ? 22 : 30, Warm);
			this.Box(V(118, 252), V(20, 120), S.Panel, 10, 1, S.Fair, 1.5);
			this.Box(V(118, 252 + 120 * (1 - H)), V(20, 120 * H), Warm, 10);
			this.Key(V(632, 250), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(632, 300), 'GUESS', 14, S.TextDim);
		},

		Waves(I) {
			const S = this.S, O = V(110, 112), Size = V(540, 212);
			this.Box(O, Size, S.Track, 14);
			for (let k = 1; k < 9; ++k) this.Line([off(O, Size.X * k / 9, 10), off(O, Size.X * k / 9, Size.Y - 10)], S.TextDim, 1, .22);
			this.Line([off(O, 10, Size.Y * .5), off(O, Size.X - 10, Size.Y * .5)], S.TextDim, 1, .4);
			const Wave = (v, Color, Width, A) => {
				const P = [], Cycles = 1.5 + v.X * 5, High = 14 + (1 - v.Y) * 78;
				for (let k = 0; k <= 160; ++k) { const T = k / 160; P.push(off(O, 12 + T * (Size.X - 24), Size.Y * .5 - sin((T - .5) * Cycles * TWO_PI + I.Elapsed * 2.4) * High)); }
				this.Line(P, Color, Width, A);
			};
			Wave(I.Spot, S.Good, 9, .55);
			Wave(I.Position, I.Closeness >= 1 ? S.Best : S.Marker, 3.5, 1);
			this.Text(V(110, 346), 'TARGET', 13, S.Good, 0);
			this.Text(V(180, 346), 'YOURS', 13, S.Text, 0);
			this.Text(V(560, 346), I.Closeness >= 1 ? 'HOLD IT' : 'MATCH', 14, I.Closeness >= 1 ? S.Best : S.TextDim, 1);
			this.Meter(V(570, 341), V(80, 10), I.Match, S.Best);
			this.Key(V(300, 384), this.Prompt(Btn.Left), I.Axis.X < -.2, true, .7);
			this.Key(V(352, 384), this.Prompt(Btn.Right), I.Axis.X > .2, true, .7);
			this.Key(V(424, 384), this.Prompt(Btn.Up), I.Axis.Y > .2, true, .7);
			this.Key(V(476, 384), this.Prompt(Btn.Down), I.Axis.Y < -.2, true, .7);
		},

		// ---- aim
		Aim(I) {
			const S = this.S, D = I.D, bCorridor = D.Mode === 'Corridor';
			this.Box(Field, V(FieldSize, FieldSize), bCorridor ? S.Bad : S.Track, 14, bCorridor ? .30 : 1);
			if (D.Mode === 'Targets') {
				const Bands = this.Ranked(D.Bands);
				for (const T of I.Targets) {
					const P = this.FieldPoint(T.Position);
					let R = 10;
					for (const [B, Rank] of Bands) { const Rb = B.Size * I.Size * FieldSize * .5; if (Rank === Bands.length - 1) R = Rb; this.Disc(P, max(3, Rb), this.Band(Rank), Rank === 0 ? 1 : .8); }
					this.Arc(P, R + 7, 0, T.Life, T.Life < .3 ? S.Bad : S.Marker, 3.5);
				}
				this.Text(V(730, 436), `${round(I.GetProgress() * D.TargetCount)} OF ${D.TargetCount}`, 14, S.TextDim, 1);
			} else {
				const Wide = I.GetPathWidth() * FieldSize, All = [], Done = [];
				for (let k = 0; k < I.Path.length; ++k) { const P = this.FieldPoint(I.Path[k]); All.push(P); if (f(k / (I.Path.length - 1)) <= I.Traced) Done.push(P); }
				this.Road(All, bCorridor ? S.Track : SC.mix(S.Track, S.Fair, .4), Wide);
				if (!bCorridor) this.Line(All, S.TextDim, 2.5, .8);
				Done.push(this.FieldPoint(I.GetPathPoint(I.Traced)));
				if (I.Traced > .002) { if (S.Glow > 0) this.Line(Done, S.Best, 15, .18 * S.Glow); this.Road(Done, S.Best, bCorridor ? 4 : 7); }
				// Where to begin or carry on, and where it ends.
				const P = !I.bDrawing && I.Phase !== 'Finished' ? this.FieldPoint(I.GetPathPoint(I.Traced)) : null;
				if (P) {
					// Since(0) is the view's clock, in place of FApp::GetCurrentTime.
					const Beat = frac(this.W.Since(0) * 1.1);
					this.Circle(P, 8 + Beat * 16, S.Accent, 3, 1 - Beat);
					this.Text(V(632, 200), I.Traced > .01 ? 'CARRY ON HERE' : 'START AT THE DOT', 14, S.Accent);
				}
				const End = this.FieldPoint(I.GetPathPoint(1));
				this.Circle(End, 8, S.Best, 3);
				if (P) this.Disc(P, 8, S.Accent);
				if (D.bHoldToDraw) { this.Key(V(632, 250), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary)); this.Text(V(632, 300), 'HOLD TO DRAW', 14, S.TextDim); }
				this.Meter(V(560, 433), V(170, 6), I.Traced, S.Best);
			}
			this.Reticle(this.FieldPoint(I.Cursor), I.IsHeld(Btn.Primary));
		},

		Rings(I) {
			const S = this.S, O = V(380, 254), N = I.Rings.length;
			const Outer = 142, Step = min(34, 116 / max(1, N));
			this.Fill([off(O, 0, -Outer - 4), off(O, -11, -Outer - 24), off(O, 11, -Outer - 24)], S.Accent);
			this.Line([off(O, 0, -Outer), off(O, 0, -18)], S.Accent, 2, .35);
			for (let k = 0; k < N; ++k) {
				const R = Outer - (N - 1 - k) * Step - Step * .5, T = I.Rings[k];
				const bGood = I.IsRingAligned(k), bPicked = k === I.SelectedRing;
				const Color = bGood ? S.Best : S.Fair;
				if (bPicked) this.Circle(O, R, S.Accent, Step * .74, .5);
				this.Arc(O, R, T + .035, T + .965, S.Track, Step * .56);
				this.Arc(O, R, T + .035, T + .965, Color, 3, .8);
				// The mark to line up.
				this.Arc(O, R, T - .024, T + .024, bGood ? S.Best : S.Marker, Step * .62);
			}
			this.Key(V(140, 240), this.Prompt(Btn.Left), I.Axis.X < -.2, true, .8);
			this.Key(V(200, 240), this.Prompt(Btn.Right), I.Axis.X > .2, true, .8);
			this.Text(V(170, 282), 'TURN', 13, S.TextDim);
			this.Key(V(610, 240), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), true, .8);
			this.Text(V(610, 282), 'NEXT RING', 13, S.TextDim);
		},
	});

	// ---- which one draws what, as FSkillCheckPainter::Draw does
	SC.views.SkillCheckTiming = function (I, View) {
		if (View === 'Circle') this.CircleTrack(I); else if (View === 'Ring') this.ShrinkingRing(I); else if (View === 'Charge') this.Charge(I); else if (View === 'Swing') this.Swing(I); else this.Bar(I, View === 'Cross');
	};
	SC.views.SkillCheckReaction = function (I) { this.Signal(I); };
	SC.views.SkillCheckNotes = function (I) { this.Notes(I); };
	SC.views.SkillCheckControl = function (I, View) { if (View === 'Fishing') this.Fishing(I); else if (View === 'Tension') this.Tension(I); else if (View === 'Gauge') this.Gauge(I); else this.Balance(I); };
	SC.views.SkillCheckEffort = function (I) { this.Effort(I); };
	SC.views.SkillCheckSequence = function (I, View) { if (View === 'Pads') this.Pads(I); else this.Sequence(I); };
	SC.views.SkillCheckSearch = function (I) {
		switch (I.D.Mode) { case 'Lockpick': this.Lockpick(I); break; case 'SafeDial': this.Dial(I); break; case 'HotAndCold': this.Heat(I); break; default: this.Waves(I); }
	};
	SC.views.SkillCheckAim = function (I) { if (I.D.Mode === 'Rings') this.Rings(I); else this.Aim(I); };
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
