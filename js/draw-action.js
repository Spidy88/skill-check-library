// The checks about timing, control and effort that were added second, ported from SkillCheckPainterAction.cpp.
(function (SC) {
	'use strict';
	const { V, clamp, lerp, round, Btn, Dir, Ease, Field, FieldSize } = SC;

	/** A point a little further on. */
	const off = (P, X, Y) => V(P.X + X, P.Y + Y);
	/** O + N * a + Side * b. */
	const along = (O, N, a, Side, b) => V(O.X + N.X * a + (Side ? Side.X * b : 0), O.Y + N.Y * a + (Side ? Side.Y * b : 0));
	/** Vectors that C++ reads as [0] and [1]. */
	const axis = (P, k) => k ? P.Y : P.X;

	// Struct methods, for the plain objects the rules use.
	const GoalSymbol = R => R.Goal >= 0 && R.Goal < R.Strip.length ? R.Strip[R.Goal] : 0;
	const SecondsLeft = B => (1 - B.Flight) * B.Seconds;
	const HeightAt = (Flight, Seconds) => 4 * Flight * (1 - Flight) * Seconds;
	/** USkillCheckNotes::LaneButton. */
	const Lanes = [[Btn.Left, Btn.Right], [Btn.Left, Btn.Down, Btn.Right], [Btn.Left, Btn.Down, Btn.Up, Btn.Right]];
	const LaneButton = (Lane, Count) => Count <= 1 ? Btn.Primary : Lanes[Math.min(Count, 4) - 2][clamp(Lane, 0, Math.min(Count, 4) - 1)];

	SC.paint({
		/** Eight easily told apart signs. */
		Sign(P, Size, Kind, A = 1) {
			const S = this.S, R = Size * .5;
			// Faded by colour, because see-through shapes show their seams.
			const Tint = Color => A === 1 ? Color : SC.mix(S.Track, Color, A);
			const Shape = (Corners, Turn, Inner, Color) => {
				// Starts in the middle, so star shapes fill correctly too.
				const Pts = [P], N = Inner < 1 ? Corners * 2 : Corners;
				for (let i = 0; i <= N; ++i) Pts.push(along(P, Dir(Turn + i / N), R * (Inner < 1 && i % 2 ? Inner : 1)));
				this.Fill(Pts, Tint(Color));
			};
			switch (Kind % 8) {
			case 0: Shape(5, 0, .45, S.Good); break;
			case 1: this.Disc(P, R * .86, Tint(S.Bad)); break;
			case 2: Shape(3, 0, 1, S.Best); break;
			case 3: Shape(4, 0, .55, S.Accent); break;
			case 4: this.BoxAt(P, V(Size * .78, Size * .78), Tint(S.Marker), 3); break;
			case 5: this.Arc(P, R * .68, 0, 1.004, Tint(S.Good), Size * .2); break;
			case 6: {
				const Color = Tint(S.Bad);
				this.Line([off(P, 0, -R * .85), off(P, 0, R * .85)], Color, Size * .28);
				this.Line([off(P, -R * .85, 0), off(P, R * .85, 0)], Color, Size * .28);
				break;
			}
			default: Shape(6, 0, 1, S.Fair); break;
			}
		},

		// ------------------------------------------------------------------ timing
		Reels(I) {
			const S = this.S, D = I.D, N = I.Reels.length;
			const Pitch = 62, Wide = 82, Gap = 14, High = Pitch * 3, Top = 146, Line_ = Top + High * .5;
			const X0 = 380 - (N * Wide + (N - 1) * Gap) * .5;
			for (let r = 0; r < N; ++r) {
				const R = I.Reels[r], O = V(X0 + r * (Wide + Gap), Top);
				const bNow = r === I.Current && I.Phase !== 'Finished';
				this.Sign(V(O.X + Wide * .5, 120), 34, GoalSymbol(R), bNow || R.bStopped ? 1 : .55);
				this.Box(O, V(Wide, High), S.Track, 10, 1, bNow ? S.Accent : R.bStopped ? S.Best : S.Fair, bNow || R.bStopped ? 3.5 : 1.2);
			}
			// How far off the line still counts.
			const Room = Math.min(1, SC.Band.Largest(D.Bands) * I.Size) * Pitch;
			this.Box(V(X0 + 3, Line_ - Room * .5), V(N * (Wide + Gap) - Gap - 6, Room), S.Best, 4, .16);
			for (let r = 0; r < N; ++r) {
				const R = I.Reels[r], X = X0 + r * (Wide + Gap);
				const Count = R.Strip.length, Near = round(R.Position);
				this.PushClip(V(X + 2, Top + 2), V(Wide - 4, High - 4));
				for (let k = -2; k <= 2; ++k) {
					const Y = (R.Position - (Near + k)) * Pitch;
					this.Sign(V(X + Wide * .5, Line_ + Y), 40, R.Strip[(Near + k + Count * 2) % Count], R.bStopped && k ? .22 : 1);
				}
				this.PopClip();
			}
			for (let Sd = -1; Sd <= 1; Sd += 2) { const X = Sd < 0 ? X0 - 12 : 760 - X0 + 12; this.Fill([V(X - Sd * 8, Line_), V(X + Sd * 12, Line_ - 10), V(X + Sd * 12, Line_ + 10)], S.Accent); }
			this.Key(V(380, 378), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
		},

		Parry(I) {
			const S = this.S, W = this.W, O = V(380, 252), Guard = 52, Far = 146;
			const Sides = clamp(I.D.Directions, 2, 4);
			for (let k = 0; k < 4; ++k) {
				if ((k === 0 && Sides < 3) || (k === 2 && Sides < 4)) continue;
				const N = Dir(k * .25);
				this.Line([along(O, N, Guard), along(O, N, Far)], S.Track, 44);
			}
			this.Circle(O, Guard, S.Best, 7, .9);
			this.Disc(O, 26, S.Track);
			const Flash = Ease(W.Since(W.LastHit), .22);
			if (Flash > 0) this.Halo(O, Guard, S.Best, 1.5 * Flash);
			for (let k = 0; k < I.Attacks.length; ++k) {
				const A = I.Attacks[k], T = I.GetReach(k);
				if (T < 0) continue;
				const Turn = (A.Direction - Btn.Up) * .25, N = Dir(Turn), Side = V(-N.Y, N.X);
				// It hangs back, then strikes.
				const P = along(O, N, lerp(Far, Guard, Math.pow(T, 1.8)));
				const Color = A.bDodge ? S.Bad : S.Marker;
				this.Halo(along(P, N, 20), 22, Color, T);
				this.Fill([P, along(P, N, 34, Side, 21), along(P, N, 24), along(P, N, 34, Side, -21)], Color, .45 + .55 * T);
				// The guard ring lights up on the side that needs it.
				this.Arc(O, Guard, Turn - .1, Turn + .1, Color, 5 + 9 * T, T);
				if (A.bDodge) this.Text(V(380, 412), `RED: DODGE WITH ${this.Prompt(Btn.Primary)}`, 15, S.Bad);
			}
			for (let k = 0; k < 4; ++k) {
				const B = Btn.Up + k;
				if ((k === 0 && Sides < 3) || (k === 2 && Sides < 4)) continue;
				const N = Dir(k * .25);
				this.Key(V(622 + N.X * 58, 262 + N.Y * 50), this.Prompt(B), I.IsHeld(B), true, .72);
			}
			this.Meter(V(560, 433), V(170, 6), I.GetProgress(), S.Best);
		},

		Juggle(I) {
			const S = this.S, D = I.D, N = I.Balls.length;
			const LaneW = 104, Top = 88, Ground = 346, X0 = 380 - N * LaneW * .5;
			// A long flight reaches the top of the lane.
			const Tall = (Ground - Top - 36) / Math.max(.1, D.FlightSeconds / I.Speed * (1 + D.FlightVariation));
			const Window = SC.Band.Largest(D.Bands) * I.Size;
			for (let k = 0; k < N; ++k) {
				const B = I.Balls[k], X = X0 + k * LaneW;
				const bReady = SecondsLeft(B) <= Window;
				this.Box(V(X + 4, Top), V(LaneW - 8, Ground - Top), S.Track, 10, .6);
				// The part of the fall in which a hit counts.
				const From = HeightAt(clamp(1 - Window / B.Seconds, .5, 1), B.Seconds) * Tall;
				if (B.Flight > .5 || bReady) this.Box(V(X + 4, Ground - From - 16), V(LaneW - 8, From + 16), S.Best, 10, bReady ? .5 : .2);
				this.Line([V(X + 6, Ground), V(X + LaneW - 6, Ground)], bReady ? S.Best : S.Fair, 5);
				const P = V(X + LaneW * .5, Ground - 17 - Math.max(0, HeightAt(clamp(B.Flight, 0, 1), B.Seconds)) * Tall);
				if (bReady) this.Halo(P, 16, S.Best);
				this.Disc(P, 16, bReady ? S.Best : S.Marker);
				const Button = LaneButton(k, N);
				this.Key(V(P.X, 384), this.Prompt(Button), I.IsHeld(Button), true, .8);
			}
			this.Text(V(730, 436), `${I.Result.Hits} OF ${D.HitsRequired}`, 14, S.TextDim, 1);
		},

		Reload(I) {
			const S = this.S, O = V(90, 214), L = 580, H = 52;
			const bJam = I.Jam > 0;
			this.Box(O, V(L, H), S.Track, 9);
			this.Box(O, V(Math.max(2, L * I.Fill), H), bJam ? S.Bad : I.bLoaded ? S.Best : S.Accent, 9, .35);
			const A = bJam || I.bLoaded ? .3 : 1;
			this.Box(off(O, I.SafeFrom * L, 0), V((1 - I.SafeFrom) * L, H), S.Good, 5, A * .8);
			this.Box(off(O, I.RiskyFrom * L, -5), V((I.RiskyTo - I.RiskyFrom) * L, H + 10), S.Best, 5, A);
			this.Text(off(O, (I.RiskyFrom + I.RiskyTo) * .5 * L, -24), 'FAST', 14, S.Best, .5, true, A);
			this.Text(off(O, (I.SafeFrom + 1) * .5 * L, -24), 'SAFE', 14, S.Good, .5, true, A);
			const M = off(O, I.Fill * L, H * .5);
			if (S.Glow > 0) for (let k = 3; k >= 1; --k) this.BoxAt(M, V(6 + k * 9, H + 20 + k * 9), S.Marker, 99, .07 * S.Glow);
			this.BoxAt(M, V(6, H + 24), bJam ? S.Bad : S.Marker, 3);
			if (bJam) { this.Text(V(380, 304), 'JAMMED', 26, S.Bad); this.Meter(V(310, 324), V(140, 7), 1 - I.Jam, S.Bad); }
			else if (I.bLoaded) this.Text(V(380, 304), 'LOADED', 26, S.Best);
			this.Key(V(380, 372), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), !bJam);
			this.Pips(V(730, 436), I.D.Reloads, I.Result.Hits, S.Best, true);
		},

		// ------------------------------------------------------------------ control
		TwoGauges(I) {
			const S = this.S, Turn = v => lerp(-.34, .34, v), R = 100;
			for (let k = 0; k < 2; ++k) {
				const O = V(k ? 530 : 230, 232);
				const Value = axis(I.Value, k), Zone = axis(I.Zone, k), Half = I.ZoneSize * .5, Tilt = axis(I.Axis, k);
				const bIn = I.IsInZone(k), bEdge = Value < .12 || Value > .88;
				this.Arc(O, R, Turn(0), Turn(1), S.Track, 22);
				this.Arc(O, R, Turn(0), Turn(.06), S.Bad, 22, .8);
				this.Arc(O, R, Turn(.94), Turn(.94 + .06), S.Bad, 22, .8);
				this.Arc(O, R, Turn(Math.max(0, Zone - Half)), Turn(Math.min(1, Zone + Half)), S.Best, 22, bIn ? 1 : .5);
				const N = Dir(Turn(clamp(Value, 0, 1))), Side = V(-N.Y, N.X);
				this.Fill([along(O, N, R - 8), along(O, N, -10, Side, 7), along(O, N, -10, Side, -7)], bEdge ? S.Bad : S.Marker);
				this.Disc(O, 11, S.Marker);
				this.Text(off(O, 0, 38), k ? 'PRESSURE' : 'HEAT', 17, bIn ? S.Best : bEdge ? S.Bad : S.Text);
				const Less = k ? Btn.Down : Btn.Left, More = k ? Btn.Up : Btn.Right;
				this.Key(off(O, -34, 122), this.Prompt(Less), Tilt < -.2, true, .8);
				this.Key(off(O, 34, 122), this.Prompt(More), Tilt > .2, true, .8);
			}
			const bBoth = I.IsInZone(0) && I.IsInZone(1);
			this.Text(V(380, 218), bBoth ? 'HOLD' : 'BOTH', 15, bBoth ? S.Best : S.TextDim);
			this.Meter(V(560, 433), V(170, 6), I.Progress, S.Best);
		},

		Pour(I) {
			const S = this.S, D = I.D, Foot = V(330, 396), H = 262, W0 = 78;
			// The narrower it gets, the faster it fills.
			const Half = L => W0 / (1 + D.Taper * .9 * L);
			// One outline instead of the C++ stack of slices, which would show seams on a canvas. The shape is the same.
			const Slab = (From, To, Color, A) => {
				const N = D.Taper <= 0 ? 1 : 8, P = [];
				for (let k = 0; k <= N; ++k) { const L = lerp(From, To, k / N); P.push(V(Foot.X - Half(L), Foot.Y - L * H)); }
				for (let k = N; k >= 0; --k) { const L = lerp(From, To, k / N); P.push(V(Foot.X + Half(L), Foot.Y - L * H)); }
				this.Fill(P, Color, A);
			};
			Slab(0, 1, S.Track, 1);
			const Seen = Math.min(I.Level, D.HideAbove);
			if (Seen > .003) Slab(0, Seen, S.Accent, 1);
			// The stream, falling onto the surface.
			if (I.Flow > .01) { const Low = Foot.Y - I.Level * H; this.Box(V(Foot.X - 9 * I.Flow, 96), V(18 * I.Flow, Math.max(1, (D.HideAbove < I.Level ? Foot.Y - H * D.HideAbove : Low) - 96)), S.Accent, 6); }
			if (D.HideAbove < 1) { Slab(D.HideAbove, 1, S.Fair, 1); this.Text(off(Foot, 0, -H * (D.HideAbove + 1) * .5), '?', 40, S.Panel); }
			const At = Half(I.Line);
			for (const [B, Rank] of this.Ranked(D.Bands)) {
				const Room = B.Size * I.Size * H, Wide = At + 16;
				this.Box(off(Foot, -Wide, -I.Line * H - Room * .5), V(Wide * 2, Room), this.Band(Rank), 3, Rank === 0 ? .85 : .35);
			}
			this.Fill([off(Foot, -At - 18, -I.Line * H), off(Foot, -At - 36, -I.Line * H - 9), off(Foot, -At - 36, -I.Line * H + 9)], S.Best);
			this.BoxAt(V(Foot.X, 90), V(44, 14), S.Fair, 4);
			this.Key(V(534, 240), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(534, 292), 'HOLD TO POUR', 14, S.TextDim);
			this.Pips(V(730, 436), D.Glasses, I.Result.Hits, S.Best, true);
		},

		Landing(I) {
			const S = this.S, O = V(170, 92), Size = V(420, 306), Ground = Size.Y - 14;
			this.Box(O, Size, S.Track, 12, .55);
			this.PushClip(O, Size);
			this.Streaks(O, Size, I.WindNow, I.Elapsed);
			this.Box(off(O, 0, Ground), V(Size.X, 14), S.Fair, 0, .7);
			this.Box(off(O, (I.Pad - I.PadSize * .5) * Size.X, Ground - 5), V(I.PadSize * Size.X, 12), S.Best, 3);
			const bSlow = I.IsSlowEnough();
			const P = off(O, I.Position.X * Size.X, Ground - 23 - I.Position.Y * (Ground - 46));
			if (I.bThrusting) { const L = 24 + 9 * Math.sin(I.Elapsed * 70); this.Halo(off(P, 0, 22), 12, S.Good); this.Fill([off(P, -8, 13), off(P, 8, 13), off(P, 0, 13 + L)], S.Good); }
			for (let Sd = -1; Sd <= 1; Sd += 2) this.Line([off(P, Sd * 9, 8), off(P, Sd * 17, 18)], S.Marker, 3);
			this.Fill([off(P, 0, -20), off(P, 13, 2), off(P, 11, 14), off(P, -11, 14), off(P, -13, 2)], S.Marker);
			this.Disc(off(P, 0, -2), 4, S.Panel);
			this.PopClip();
			this.Key(V(84, 190), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary) || I.IsHeld(Btn.Up), true, .85);
			this.Text(V(84, 230), 'HOLD: THRUST', 12, S.TextDim);
			this.Key(V(56, 290), this.Prompt(Btn.Left), I.Axis.X < -.2, true, .75);
			this.Key(V(112, 290), this.Prompt(Btn.Right), I.Axis.X > .2, true, .75);
			// Falling speed against the most that is safe.
			const Fall = Math.max(0, -I.Velocity.Y), Safe = SC.Band.Largest(I.D.Bands) * I.Size;
			this.Text(V(672, 132), 'FALLING', 12, S.TextDim);
			this.Box(V(660, 146), V(24, 120), S.Track, 8);
			const Top = Math.max(Safe * 2.2, .5);
			this.Box(V(660, 146), V(24, 120 * Safe / Top), S.Best, 8, .35);
			this.Box(V(652, 143 + 120 * Math.min(1, Fall / Top)), V(40, 6), bSlow ? S.Best : S.Bad, 3);
			this.Text(V(672, 284), bSlow ? 'SAFE' : 'TOO FAST', 14, bSlow ? S.Best : S.Bad);
			if (I.D.FuelSeconds > 0) { this.Text(V(672, 326), 'FUEL', 12, S.TextDim); this.Meter(V(622, 338), V(100, 9), I.Fuel, I.Fuel < .25 ? S.Bad : S.Accent); }
		},

		Chase(I) {
			const S = this.S;
			this.Box(Field, V(FieldSize, FieldSize), S.Track, 14);
			const P = this.FieldPoint(I.Target), R = I.GetRadius() * FieldSize;
			if (!I.bHidden) {
				if (I.bOnTarget) this.Halo(P, R, S.Best);
				this.Disc(P, R, I.bOnTarget ? S.Best : S.Good, .85);
				this.Circle(P, R, S.Marker, 2.5);
				this.Disc(P, Math.max(2.5, R * .22), S.Panel);
			}
			this.Reticle(this.FieldPoint(I.Cursor), false);
			this.Text(V(632, 214), I.bOnTarget ? 'STAY ON IT' : I.bHidden ? 'WHERE IS IT?' : 'CATCH UP', 18, I.bOnTarget ? S.Best : S.Bad);
			this.Text(V(632, 246), `${Math.floor(I.Progress * 100)}%`, 32, S.Text);
			this.Meter(V(560, 433), V(170, 6), I.Progress, S.Best);
		},

		// ------------------------------------------------------------------ effort
		Pump(I) {
			const S = this.S, D = I.D, O = V(330, 240), Radius = v => 26 + v * 112;
			const Tight = I.Level / I.Limit;
			if (!D.bHideZone) {
				const R0 = Radius(I.Limit - I.ZoneSize), R1 = Radius(I.Limit);
				this.Circle(O, (R0 + R1) * .5, SC.mix(S.Track, S.Best, .45), R1 - R0);
				this.Circle(O, R1 + 2, S.Bad, 4);
			}
			// It trembles as it gets tight, which is the only hint when the zone is hidden.
			const Shake = clamp((Tight - .72) / .28, 0, 1) * S.Motion;
			const P = off(O, Math.sin(I.Elapsed * 61) * 4 * Shake, Math.cos(I.Elapsed * 47) * 4 * Shake);
			const R = Radius(I.Level);
			const Skin = D.bHideZone ? S.Accent : SC.mix(S.Accent, S.Bad, clamp((Tight - .7) / .3, 0, 1));
			this.Fill([off(P, 0, R - 3), off(P, -9, R + 12), off(P, 9, R + 12)], Skin);
			this.Disc(P, R, Skin, .92);
			this.Arc(P, R * .72, .8, .92, S.Marker, 5, .55);
			if (I.Hold > .01) this.GlowArc(P, R * .42, 0, I.Hold, S.Marker, 7);
			this.Key(V(566, 236), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(566, 290), I.Hold > 0 ? 'LEAVE IT' : 'TAP TO PUMP', 15, I.Hold > 0 ? S.Best : S.TextDim);
			this.Pips(V(730, 436), D.Balloons, I.Result.Hits, S.Best, true);
		},

		Sprint(I) {
			const S = this.S, O = V(70, 196), L = 620;
			const bDown = I.Collapse > 0;
			this.Box(off(O, 0, 26), V(L, 9), S.Track, 5);
			this.Box(off(O, 0, 26), V(Math.max(2, L * I.Progress), 9), S.Best, 5);
			for (let r = 0; r < 4; ++r) for (let c = 0; c < 2; ++c) this.Box(off(O, L - 2 + c * 9, -34 + r * 9), V(9, 9), (r + c) % 2 ? S.Marker : S.Track, 0);
			this.Line([off(O, L - 2, -34), off(O, L - 2, 28)], S.Marker, 3);
			const Runner = (At, Color, Phase, bFallen) => {
				const F = off(O, At * L, 24);
				if (bFallen) { this.Line([off(F, -20, -6), off(F, 8, -6)], Color, 9); this.Disc(off(F, 18, -8), 8, Color); return; }
				const Sw = Math.sin(Phase) * 11;
				this.Line([off(F, -Sw, 0), off(F, 0, -18), off(F, Sw, 0)], Color, 6);
				this.Line([off(F, 0, -18), off(F, 5, -36)], Color, 8);
				this.Line([off(F, 4 - Sw, -24), off(F, 4, -33), off(F, 4 + Sw, -24)], Color, 5);
				this.Disc(off(F, 8, -46), 8, Color);
			};
			if (I.D.ChaserSpeed > 0 && I.Chaser > -.06) { this.Halo(off(O, I.Chaser * L, -6), 20, S.Bad); Runner(I.Chaser, S.Bad, I.Elapsed * 13, false); }
			Runner(I.Progress, bDown ? S.Fair : S.Marker, I.Progress * 95, bDown);
			this.Text(V(180, 278), 'BREATH', 14, S.TextDim, 0);
			this.Meter(V(260, 270), V(320, 18), I.Stamina, bDown || I.Stamina < .25 ? S.Bad : I.Stamina < .5 ? S.Good : S.Best);
			if (bDown) this.Text(V(380, 312), 'OUT OF BREATH', 20, S.Bad);
			else if (I.Stamina < .25) this.Text(V(380, 312), 'EASE OFF', 20, S.Bad);
			this.Key(V(380, 368), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), !bDown);
		},
	});

	SC.views.SkillCheckReels = function (I) { this.Reels(I); };
	SC.views.SkillCheckParry = function (I) { this.Parry(I); };
	SC.views.SkillCheckJuggle = function (I) { this.Juggle(I); };
	SC.views.SkillCheckReload = function (I) { this.Reload(I); };
	SC.views.SkillCheckGauges = function (I) { this.TwoGauges(I); };
	SC.views.SkillCheckPour = function (I) { this.Pour(I); };
	SC.views.SkillCheckLanding = function (I) { this.Landing(I); };
	SC.views.SkillCheckChase = function (I) { this.Chase(I); };
	SC.views.SkillCheckPump = function (I) { this.Pump(I); };
	SC.views.SkillCheckSprint = function (I) { this.Sprint(I); };
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
