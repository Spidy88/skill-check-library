// The checks about signals, searching, aiming, puzzles and nerve that were added second, ported from SkillCheckPainterPuzzle.cpp.
(function (SC) {
	'use strict';
	const { V, clamp, lerp, round, Btn, Dir, Ease, Field, FieldSize } = SC;

	/** A point a little further on. */
	const off = (P, X, Y) => V(P.X + X, P.Y + Y);
	/** O + N * a. */
	const along = (O, N, a) => V(O.X + N.X * a, O.Y + N.Y * a);
	/** %+d */
	const signed = n => (n >= 0 ? '+' : '') + n;
	/** FSkillCheckTile::Opens. Side 0 is up, then clockwise. */
	const Opens = (T, Side) => { const Local = (Side - T.Turn + 8) % 4; return Local === 0 || Local === (T.bCorner ? 1 : 2); };
	const passed = I => I.Result.Outcome === 'Passed';

	SC.paint({
		/** An arrow in any direction, in turns. */
		Pointer(C, Size, Turn, Color, A = 1) {
			const F = Dir(Turn), R = V(-F.Y, F.X), at = (a, b) => V(C.X + F.X * Size * a + R.X * Size * b, C.Y + F.Y * Size * a + R.Y * Size * b);
			this.Line([at(-.42, 0), at(.3, 0)], Color, Size * .17, A);
			this.Fill([at(.52, 0), at(.06, .36), at(.06, -.36)], Color, A);
		},

		/** Shows which way the wind blows, and how hard. */
		Streaks(TopLeft, Size, Wind, Time) {
			if (Math.abs(Wind) < .001) return;
			for (let k = 0; k < 12; ++k) {
				const X = SC.frac(k * .381 + Time * Wind * 1.6 + 50) * (Size.X + 60) - 30, Y = (k + 1) * Size.Y / 13;
				this.Line([off(TopLeft, X, Y), off(TopLeft, X + Wind * 130, Y)], this.S.TextDim, 2.5, .5);
			}
		},

		// ------------------------------------------------------------------ signals
		GoStop(I) {
			const S = this.S, O = V(380, 224), bReversed = I.D.bReversed;
			if (I.bShowing && I.Phase === 'Running') {
				// The shape and the word are always true; only the colour may lie.
				const Color = !!I.bStop !== !!I.bWrongColor ? S.Bad : S.Best;
				if (I.bStop) {
					const P = [];
					for (let k = 0; k < 8; ++k) P.push(along(O, Dir((k + .5) / 8), 98));
					this.Fill(P, Color);
					this.Text(O, 'STOP', 42, S.Marker);
				} else {
					this.Halo(O, 90, Color);
					this.Disc(O, 90, Color);
					this.Text(O, 'GO', 52, S.Panel);
				}
				this.Arc(O, 112, 0, I.TimeLeft, S.Marker, 5, .8);
			} else {
				this.Disc(O, 60, S.Track);
				for (let k = -1; k <= 1; ++k) this.Disc(off(O, k * 24, 0), 5, S.TextDim);
			}
			if (bReversed) this.Text(V(660, 224), 'REVERSED', 20, S.Bad);
			this.Key(V(380, 378), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(462, 378), bReversed ? 'PRESS ON STOP' : 'PRESS ON GO', 14, bReversed ? S.Bad : S.TextDim, 0);
			this.Meter(V(560, 433), V(170, 6), I.GetProgress(), S.Best);
		},

		Typing(I) {
			const S = this.S, D = I.D, N = I.Phrase.length, Next = I.GetNext();
			const Step = Math.min(40, 690 / Math.max(1, N)), Y = 236;
			const X0 = 380 - (N - 1) * Step * .5;
			const bOver = I.Phase === 'Finished';
			this.Box(V(X0 - Step, Y - 40), V((N + 1) * Step, 80), S.Track, 14, .7);
			for (let k = 0; k < N; ++k) {
				const P = V(X0 + k * Step, Y);
				const bDone = I.IsTyped(k), bNow = k === Next && !bOver, bSpace = I.Phrase[k] === ' ';
				if (bNow) this.BoxAt(P, V(Step * .96, 58), S.Accent, 7, .35, S.Accent, 2);
				if (bSpace) { if (bNow) this.Box(off(P, -Step * .3, 14), V(Step * .6, 4), S.Marker, 2); continue; }
				const bHide = I.bHidden && !bDone && !bOver;
				this.Text(P, bHide ? '?' : I.Phrase[k], Step * .86, bDone ? S.Best : bHide ? S.TextDim : bNow ? S.Marker : S.Text);
			}
			if (D.bBackwards) { this.Text(V(380, 166), 'FROM THE END', 18, S.Bad); this.Pointer(V(476, 166), 26, .75, S.Bad); }
			else if (D.ShowSeconds > 0 && !bOver) this.Text(V(380, 166), I.bHidden ? 'FROM MEMORY' : 'REMEMBER', 18, S.Accent);
			this.Text(V(380, 318), 'USE THE KEYBOARD', 14, S.TextDim);
			if (D.PhraseCount > 1) this.Pips(V(730, 436), D.PhraseCount, bOver && passed(I) ? D.PhraseCount : I.Round, S.Best, true);
		},

		Echo(I) {
			const S = this.S, D = I.D, Y = 232, N = I.Times.length;
			this.Box(V(90, Y - 34), V(580, 68), S.Track, 34, .7);
			if (I.bListening) {
				this.Text(V(380, 156), 'LISTEN', 26, S.Accent);
				if (D.bSoundOnly) this.Text(V(380, Y), 'TURN THE SOUND ON', 15, S.TextDim);
				else for (const T of I.Times) {
					// They sit as far apart as they sound.
					const P = V(130 + 500 * T / Math.max(.01, I.Times[N - 1]), Y);
					const Lit = I.Clock >= T ? Ease(I.Clock - T, .3) : 0;
					if (Lit > 0) this.Halo(P, 14 + 8 * Lit, S.Accent, 1.6 * Lit);
					this.Disc(P, 12 + 7 * Lit * S.Motion, I.Clock >= T ? S.Accent : S.Fair);
				}
			} else {
				this.Text(V(380, 156), 'YOUR TURN', 26, S.Best);
				// Evenly spaced now, so the rhythm has to be remembered.
				const Step = Math.min(52, 520 / N), bOver = I.Phase === 'Finished' && passed(I);
				for (let k = 0; k < N; ++k) { const P = V(380 + (k - (N - 1) * .5) * Step, Y); if (k < I.Entered || bOver) this.Disc(P, 13, S.Best); else this.Circle(P, 12, S.Fair, 3); }
			}
			this.Key(V(380, 340), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), !I.bListening);
			this.Text(V(730, 436), `ROUND ${Math.min(I.Round + 1, D.Rounds)} OF ${D.Rounds}`, 14, S.TextDim, 1);
		},

		// ------------------------------------------------------------------ search
		OddOne(I) {
			const S = this.S, D = I.D;
			this.Box(off(Field, -6, -6), V(FieldSize + 12, FieldSize + 12), S.Track, 14, .6);
			const Cell = I.GetCellSize() * FieldSize, Shown = I.GetRevealed();
			for (let k = 0, Count = I.GetCellCount(); k < Count; ++k) {
				const P = this.FieldPoint(I.GetCell(k));
				if (k === Shown) this.BoxAt(P, V(Cell * .94, Cell * .94), S.Best, 8, .45, S.Best, 3);
				else if (k === I.Selected && Shown === -1) this.BoxAt(P, V(Cell * .94, Cell * .94), S.Accent, 8, .22, S.Accent, 2.5);
				const { Direction, Scale: Big, Opening } = I.GetLook(k);
				this.Arc(P, Cell * .29 * Big, Direction + Opening * .5, Direction + 1 - Opening * .5, k === Shown ? S.Marker : S.Text, Cell * .13 * Big);
			}
			this.Key(V(632, 220), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(632, 270), 'THAT ONE', 14, S.TextDim);
			if (D.SecondsPerRound > 0) this.Meter(V(290, 433), V(180, 6), I.RoundTimeLeft, I.RoundTimeLeft < .3 ? S.Bad : S.Accent);
			this.Pips(V(730, 436), D.Rounds, I.Result.Hits, S.Best, true);
		},

		Pins(I) {
			const S = this.S, N = I.Pins.length;
			const Step = 56, Wide = 34, Line_ = 226, Travel = 112;
			const X0 = 330 - (N - 1) * Step * .5;
			this.Box(V(X0 - 44, 92), V((N - 1) * Step + 88, 288), S.Track, 12, .55, S.Fair, 1.5);
			const Room = SC.Band.Largest(I.D.Bands) * I.Size * Travel;
			this.Box(V(X0 - 44, Line_ - Room * .5), V((N - 1) * Step + 88, Room), S.Best, 2, .22);
			this.Line([V(X0 - 52, Line_), V(X0 + (N - 1) * Step + 52, Line_)], S.Best, 2.5);
			for (let k = 0; k < N; ++k) {
				const P = I.Pins[k], bNow = k === I.Selected, bStiff = bNow && I.bFeelsStiff;
				const X = X0 + k * Step + (bStiff ? Math.sin(I.Elapsed * 90) * 1.8 * S.Motion : 0);
				// Where the two halves of the pin meet. Set pins stay on the line.
				const Cut = Line_ + (P.Goal - P.Lift) * Travel, Rest = Line_ + P.Goal * Travel;
				const Spring = [];
				for (let j = 0; j <= 10; ++j) Spring.push(V(X + (j % 2 ? 9 : -9), lerp(100, Cut - 44, j / 10)));
				this.Line(Spring, S.TextDim, 2, .7);
				const Edge = bStiff ? S.Marker : null, EdgeWidth = bStiff ? 3 : 0;
				this.Box(V(X - Wide * .5, Cut - 44), V(Wide, 42), P.bSet ? S.Best : S.Accent, 5, 1, Edge, EdgeWidth);
				this.Box(V(X - Wide * .5, P.bSet ? Rest : Cut + 1), V(Wide, 40), P.bSet ? S.Best : S.Good, 9, P.bSet ? .55 : 1, Edge, EdgeWidth);
				if (bNow) this.Fill([V(X, 388), V(X - 11, 406), V(X + 11, 406)], S.Accent);
				if (bNow && !P.bSet && P.Lift > .01) this.Line([V(X, Cut + 43), V(X, 390)], S.Marker, 4);
			}
			this.Key(V(612, 176), this.Prompt(Btn.Left), I.IsHeld(Btn.Left), true, .75);
			this.Key(V(668, 176), this.Prompt(Btn.Right), I.IsHeld(Btn.Right), true, .75);
			this.Text(V(640, 212), 'CHOOSE A PIN', 13, S.TextDim);
			this.Key(V(640, 274), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), true, .8);
			this.Text(V(640, 312), I.bFeelsStiff ? 'STIFF: STOP AT THE LINE' : 'HOLD TO LIFT', 13, I.bFeelsStiff ? S.Best : S.TextDim);
			this.Pips(V(730, 436), N, round(I.GetProgress() * N), S.Best, true);
		},

		// ------------------------------------------------------------------ aim
		Slice(I) {
			const S = this.S, D = I.D, Whole = V(FieldSize, FieldSize);
			this.Box(Field, Whole, S.Track, 14);
			this.PushClip(Field, Whole);
			const R = I.GetRadius() * FieldSize;
			for (const T of I.Targets) {
				const P = this.FieldPoint(T.Position);
				this.Disc(P, R, T.bBomb ? S.Bad : S.Good);
				if (T.bBomb) this.Cross(P, R * .42, S.Marker, R * .18);
				else { this.Disc(P, R * .74, S.Panel, .8); this.Pointer(P, R * 1.15, T.Direction, S.Marker); }
				if (!D.bTossed) this.Arc(P, R + 6, 0, T.Life, T.Life < .3 ? S.Bad : S.Marker, 3.5);
			}
			const Count = I.Trail.length;
			for (let k = 1; k < Count; ++k) this.Line([this.FieldPoint(I.Trail[k - 1]), this.FieldPoint(I.Trail[k])], S.Marker, 2 + 8 * k / Count, .25 + .75 * k / Count);
			this.PopClip();
			this.Reticle(this.FieldPoint(I.Cursor), I.IsHeld(Btn.Primary));
			this.Key(V(632, 210), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(632, 260), 'HOLD AND SWIPE', 14, S.TextDim);
			if (D.bButtonsCut) this.Text(V(632, 284), 'or press the direction', 13, S.TextDim, .5, false);
			this.Text(V(730, 436), `${round(I.GetProgress() * D.TargetCount)} OF ${D.TargetCount}`, 14, S.TextDim, 1);
		},

		Lob(I) {
			const S = this.S, D = I.D, O = V(50, 88), Size = V(660, 272), Ground = 344;
			const Spot = P => V(O.X + P.X * Size.X, Ground - P.Y * Size.X);
			this.Box(O, Size, S.Track, 12, .5);
			this.PushClip(O, Size);
			this.Streaks(O, V(Size.X, 220), I.WindNow, I.Elapsed);
			this.Box(V(O.X, Ground), V(Size.X, 20), S.Fair, 0, .6);
			if (D.WallHeight > 0) this.Box(V(O.X + I.WallX * Size.X - 5, Ground - D.WallHeight * Size.X), V(10, D.WallHeight * Size.X), S.Bad, 3, .85);
			for (const [B, Rank] of this.Ranked(D.Bands)) { const W0 = B.Size * I.Size * Size.X; this.Box(V(O.X + I.Target * Size.X - W0 * .5, Ground - (Rank ? 7 : 11)), V(W0, Rank ? 14 : 18), this.Band(Rank), 4); }
			const Flag = V(O.X + I.Target * Size.X, Ground - 10);
			this.Line([Flag, off(Flag, 0, -42)], S.Marker, 3);
			this.Fill([off(Flag, 0, -42), off(Flag, 20, -34), off(Flag, 0, -25)], S.Best);
			for (let k = 0; k < I.Trail.length; ++k) this.Disc(Spot(I.Trail[k]), 2.6, S.TextDim, .8);
			const Hand = Spot(V(.05, .05));
			if (!I.bFlying) {
				const Path = I.GetPreview();
				for (let k = 2; k < Path.length; k += 3) this.Disc(Spot(Path[k]), 3.4, S.Accent, 1 - .7 * k / Path.length);
				const A = I.Angle * Math.PI / 180, N = V(Math.cos(A), -Math.sin(A));
				this.Line([along(Hand, N, 14), along(Hand, N, 44 + 30 * I.Power)], I.bCharging ? S.Good : S.Marker, 6);
			}
			this.Line([V(Hand.X, Ground), off(Hand, 0, 6)], S.Marker, 9);
			const Ball = Spot(I.Ball);
			this.Disc(Ball, 9, S.Good);
			// Too high to see: mark where it is.
			if (Ball.Y < O.Y) this.Fill([V(Ball.X, O.Y + 6), V(Ball.X - 9, O.Y + 20), V(Ball.X + 9, O.Y + 20)], S.Good);
			this.PopClip();
			this.Key(V(82, 392), this.Prompt(Btn.Up), I.Axis.Y > .2, true, .66);
			this.Key(V(128, 392), this.Prompt(Btn.Down), I.Axis.Y < -.2, true, .66);
			this.Text(V(160, 392), `ANGLE ${round(I.Angle)}\u00B0`, 14, S.Text, 0);
			this.Key(V(352, 392), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), !I.bFlying, .7);
			this.Text(V(404, 392), 'POWER', 14, S.Text, 0);
			this.Meter(V(470, 386), V(190, 13), I.Power, S.Good);
			this.Pips(V(730, 436), D.HitsRequired, I.Result.Hits, S.Best, true);
		},

		// ------------------------------------------------------------------ puzzle
		Circuit(I) {
			const S = this.S, D = I.D, Cell = I.GetCellSize() * FieldSize;
			const Half = V(I.Columns * Cell * .5, I.Rows * Cell * .5);
			this.Box(V(380 - Half.X - 5, 250 - Half.Y - 5), V(Half.X * 2 + 10, Half.Y * 2 + 10), S.Track, 10, .5);
			const bWon = I.Phase === 'Finished' && passed(I);
			const In = off(this.FieldPoint(I.GetCell(I.StartRow * I.Columns)), -Cell * .5, 0), End = off(this.FieldPoint(I.GetCell(I.EndRow * I.Columns + I.Columns - 1)), Cell * .5, 0);
			for (let k = 0; k < I.Tiles.length; ++k) {
				const T = I.Tiles[k], P = this.FieldPoint(I.GetCell(k));
				const bFilled = I.IsFilled(k), bOn = bFilled || bWon || (T.bPowered && !D.bHidePower), bNow = k === I.Selected;
				this.BoxAt(P, V(Cell * .93, Cell * .93), S.Panel, 7, .75, bNow ? S.Accent : S.Track, bNow ? 3.5 : 1.2);
				const Color = bFilled ? S.Bad : bOn ? S.Best : S.Fair, Wire = [];
				for (let s = 0; s < 4; ++s) if (Opens(T, s)) { if (Wire.length) Wire.push(P); Wire.push(along(P, Dir(s * .25), Cell * .465)); }
				if (bOn && S.Glow > 0) this.Line(Wire, Color, Cell * .34, .16 * S.Glow);
				this.Line(Wire, Color, Cell * .17);
				if (T.bCorner) this.Disc(P, Cell * .085, Color);
			}
			this.Line([off(In, -30, 0), In], S.Best, Cell * .17);
			this.Disc(off(In, -34, 0), 11, S.Best);
			this.Line([End, off(End, 30, 0)], bWon ? S.Best : S.Fair, Cell * .17);
			this.Circle(off(End, 34, 0), 10, bWon ? S.Best : S.Marker, 4);
			this.Key(V(660, 210), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(660, 260), 'TURN', 14, S.TextDim);
			if (I.MovesLeft >= 0) this.Text(V(660, 306), `${I.MovesLeft} TURNS LEFT`, 15, I.MovesLeft < 3 ? S.Bad : S.Text);
			if (D.FlowSeconds > 0) this.Text(V(660, 306), I.Flow < 0 ? 'CURRENT COMING' : 'STAY AHEAD', 14, S.Bad);
			if (D.bLinked && I.Selected % I.Columns < I.Columns - 1) this.Circle(this.FieldPoint(I.GetCell(I.Selected + 1)), Cell * .4, S.Good, 3);
		},

		Switches(I) {
			const S = this.S, Cell = I.GetCellSize() * FieldSize, Count = I.Columns * I.Rows;
			const bPlaying = I.Phase !== 'Finished', bLinks = I.D.bShowLinks && bPlaying;
			const From = this.FieldPoint(I.GetCell(I.Selected));
			for (let k = 0; k < Count; ++k) {
				const P = this.FieldPoint(I.GetCell(k));
				const bLit = I.IsLit(k), bNow = k === I.Selected && bPlaying, bWill = bLinks && k !== I.Selected && I.Flips(I.Selected, k);
				if (bLit) this.Halo(P, Cell * .32, S.Good, .8);
				this.BoxAt(P, V(Cell * .84, Cell * .84), bLit ? S.Good : S.Track, 12, 1, bNow ? S.Accent : bWill ? S.Marker : S.Fair, bNow ? 5 : bWill ? 3.5 : 1.2);
				// A mark as well as the colour.
				if (bLit) this.Disc(P, Cell * .15, S.Panel, .85); else this.Circle(P, Cell * .14, S.TextDim, 3);
			}
			if (bLinks) for (let k = 0; k < Count; ++k) if (k !== I.Selected && I.Flips(I.Selected, k)) this.Line([From, this.FieldPoint(I.GetCell(k))], S.Accent, 4, .55);
			this.Key(V(652, 200), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(652, 250), 'PRESS SWITCH', 14, S.TextDim);
			if (I.MovesLeft >= 0) { this.Text(V(652, 304), I.MovesLeft, 32, I.MovesLeft < 3 ? S.Bad : S.Text); this.Text(V(652, 332), 'PRESSES LEFT', 13, S.TextDim); }
			this.Text(V(730, 436), `${round(I.GetProgress() * Count)} OF ${Count} LIT`, 14, S.TextDim, 1);
		},

		Untangle(I) {
			const S = this.S;
			this.Box(off(Field, -8, -8), V(FieldSize + 16, FieldSize + 16), S.Track, 14, .55);
			let Left = 0;
			for (let k = 0; k < I.Wires.length; ++k) {
				const bCrossed = I.Crossed[k];
				if (bCrossed) ++Left;
				this.Line([this.FieldPoint(I.Points[I.Wires[k].X]), this.FieldPoint(I.Points[I.Wires[k].Y])], bCrossed ? S.Bad : S.Best, bCrossed ? 4 : 5.5, bCrossed ? .85 : 1);
			}
			const Near = I.Dragged !== -1 ? I.Dragged : I.GetNearest();
			for (let k = 0; k < I.Points.length; ++k) {
				const P = this.FieldPoint(I.Points[k]);
				if (I.IsLocked(k)) { this.BoxAt(P, V(24, 24), S.Fair, 4, 1, S.Marker, 2.5); this.Disc(P, 4, S.Panel); continue; }
				if (k === Near) this.Halo(P, 14, S.Accent, 1.4);
				this.Disc(P, k === Near ? 14 : 11, k === Near ? S.Accent : S.Marker);
			}
			this.Reticle(this.FieldPoint(I.Cursor), I.IsHeld(Btn.Primary));
			this.Key(V(652, 190), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary));
			this.Text(V(652, 240), 'HOLD TO DRAG', 14, S.TextDim);
			this.Text(V(652, 296), Left, 34, Left ? S.Bad : S.Best);
			this.Text(V(652, 326), 'STILL CROSSED', 13, S.TextDim);
			if (I.DragsLeft >= 0) this.Text(V(730, 436), `${I.DragsLeft} DRAGS LEFT`, 14, I.DragsLeft < 3 ? S.Bad : S.TextDim, 1);
		},

		// ------------------------------------------------------------------ nerve
		Dice(I) {
			const S = this.S, D = I.D;
			const bReady = I.Stage === 'Ready', bRolling = I.Stage === 'Rolling', bLanded = I.Stage === 'Landed', bNudges = D.PerfectNudge + D.GoodNudge > 0;
			const Verdict = !bLanded ? S.Text : I.WouldPass() ? S.Best : S.Bad;
			const Die = (P, R, Face, Color, A, Index) => {
				// Tumbles, then settles upright.
				const Spin = bRolling ? (1 - I.Roll) ** 2 * (2.2 + Index * .4) * S.Motion : 0, Hop = bRolling ? Math.abs(Math.sin(I.Roll * 11 + Index)) * 16 * (1 - I.Roll) * S.Motion : 0;
				const Shape = [], Corners = D.Sides === 6 ? 4 : 6, Mid = off(P, 0, -Hop);
				for (let k = 0; k < Corners; ++k) Shape.push(along(Mid, Dir(Spin + (k + (Corners === 4 ? .5 : 0)) / Corners), R * (Corners === 4 ? 1.22 : 1)));
				this.Fill(Shape, Color, A);
				this.Text(Mid, bReady ? '?' : Face, R * .82, S.Panel, .5, true, A);
			};
			const N = I.Faces.length, R = N > 1 ? 36 : 52, Step = R * 2.25;
			const bTwo = I.Dropped.length > 0, Center = V(bTwo ? 210 : 250, 206);
			if (bLanded) this.Halo(Center, R * (N > 1 ? 2.2 : 1), Verdict);
			for (let k = 0; k < N; ++k) Die(off(Center, (k - (N - 1) * .5) * Step, 0), R, I.Faces[k], bLanded ? Verdict : S.Marker, 1, k);
			if (bTwo) for (let k = 0; k < I.Dropped.length; ++k) Die(off(Center, N * Step * .5 + 40 + k * 50, 24), 25, I.Dropped[k], S.Fair, .55, k + 3);
			// The sum, as it stands.
			const X = 566;
			this.Text(V(X, 116), `NEED ${I.TargetNumber}`, 25, S.Accent);
			this.Text(V(X - 10, 156), 'BONUS', 15, S.TextDim, 1); this.Text(V(X + 14, 156), signed(I.Bonus), 19, S.Text, 0);
			if (bNudges) { this.Text(V(X - 10, 184), 'NUDGE', 15, S.TextDim, 1); this.Text(V(X + 14, 184), I.bNudged ? signed(I.Nudge) : '-', 19, I.Nudge > 0 ? S.Best : I.Nudge < 0 ? S.Bad : S.Text, 0); }
			if (bLanded) { this.Text(V(X, 236), I.GetTotal(), 50, Verdict); this.Text(V(X, 272), 'TOTAL', 13, S.TextDim); }
			else {
				const Now = I.GetChance(I.Nudge), Best = I.bNudged ? Now : I.GetChance(D.PerfectNudge);
				this.Text(V(X, 232), `${round(Now * 100)}%`, 40, S.Text);
				this.Text(V(X, 268), Best > Now ? `CHANCE, ${round(Best * 100)}% WITH A PERFECT NUDGE` : 'CHANCE', 13, S.TextDim);
			}
			// The nudge bar runs while the dice roll.
			if (bNudges) {
				const O = V(110, 312), L = 540, H = 24, A = I.bNudged || bLanded ? .4 : 1;
				this.Box(O, V(L, H), S.Track, 7);
				const Wide = D.GoodSize * I.Size, Thin = D.PerfectSize * I.Size;
				this.Box(off(O, (I.NudgeCenter - Wide * .5) * L, 0), V(Wide * L, H), S.Good, 4, A);
				this.Box(off(O, (I.NudgeCenter - Thin * .5) * L, -3), V(Thin * L, H + 6), S.Best, 4, A);
				if (bRolling) this.BoxAt(off(O, I.Roll * L, H * .5), V(6, H + 18), S.Marker, 3, I.bNudged ? .4 : 1);
			}
			this.Key(V(380, 382), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), bReady || (bRolling && !I.bNudged), .9);
			this.Text(V(462, 382), bReady ? 'ROLL' : bRolling && !I.bNudged && bNudges ? 'NUDGE ON THE TARGET' : '', 15, S.TextDim, 0);
		},

		PushLuck(I) {
			const S = this.S, D = I.D, O = V(70, 98), Size = V(400, 230);
			this.Box(O, Size, S.Track, 12, .55);
			// The climb so far. The view stretches as it grows.
			const Wide = Math.max(2, I.Climbing * 1.15), Tall = Math.max(D.Goal * .35, I.Reward * 1.25);
			const Color = I.bBust ? S.Bad : I.bResting ? S.Best : I.bShaking ? S.Bad : S.Good;
			const Shake = I.bShaking ? 5 * S.Motion : 0;
			const Off = V(Math.sin(I.Climbing * 83) * Shake, Math.cos(I.Climbing * 67) * Shake);
			const P = [];
			for (let k = 0; k <= 60; ++k) {
				const T = I.Climbing * k / 60;
				P.push(V(O.X + Off.X + 14 + T / Wide * (Size.X - 28), O.Y + Off.Y + Size.Y - 14 - Math.min(1, I.GetRewardAt(T) / Tall) * (Size.Y - 44)));
			}
			const Tip = P[P.length - 1];
			if (S.Glow > 0) this.Line(P, Color, 16, .16 * S.Glow);
			this.Line(P, Color, 6);
			if (I.bBust) for (let k = 0; k < 8; ++k) { const N = Dir(k / 8); this.Line([along(Tip, N, 12), along(Tip, N, 30)], S.Bad, 5); }
			else { this.Halo(Tip, 11, Color); this.Disc(Tip, 11, S.Marker); }
			this.Text(V(O.X + 24 + Off.X, O.Y + 44 + Off.Y), I.bBust ? 'BUST' : round(I.Reward), 54, I.bResting || I.bShaking ? Color : S.Text, 0);
			if (I.bShaking) this.Text(off(O, 26, 86), 'TAKE IT!', 20, S.Bad, 0);
			else if (I.bResting && !I.bBust) this.Text(off(O, 26, 86), 'BANKED', 20, S.Best, 0);
			this.Text(V(606, 128), 'BANKED', 14, S.TextDim);
			this.Text(V(606, 162), round(I.Banked), 40, S.Best);
			this.Text(V(606, 196), `OF ${D.Goal}`, 17, S.Text);
			this.Meter(V(526, 214), V(160, 12), I.GetProgress(), S.Best);
			this.Text(V(606, 262), `${I.TriesLeft} ${I.TriesLeft === 1 ? 'TRY' : 'TRIES'} LEFT`, 15, I.TriesLeft < 2 ? S.Bad : S.TextDim);
			if (D.bLoseEverything) this.Text(V(606, 290), 'A BUST LOSES IT ALL', 13, S.Bad);
			this.Key(V(270, 378), this.Prompt(Btn.Primary), I.IsHeld(Btn.Primary), !I.bResting);
			this.Text(V(352, 378), 'TAKE IT', 15, S.TextDim, 0);
		},
	});

	SC.views.SkillCheckGoStop = function (I) { this.GoStop(I); };
	SC.views.SkillCheckTyping = function (I) { this.Typing(I); };
	SC.views.SkillCheckEcho = function (I) { this.Echo(I); };
	SC.views.SkillCheckOddOne = function (I) { this.OddOne(I); };
	SC.views.SkillCheckPins = function (I) { this.Pins(I); };
	SC.views.SkillCheckSlice = function (I) { this.Slice(I); };
	SC.views.SkillCheckLob = function (I) { this.Lob(I); };
	SC.views.SkillCheckCircuit = function (I) { this.Circuit(I); };
	SC.views.SkillCheckSwitches = function (I) { this.Switches(I); };
	SC.views.SkillCheckUntangle = function (I) { this.Untangle(I); };
	SC.views.SkillCheckDice = function (I) { this.Dice(I); };
	SC.views.SkillCheckPushLuck = function (I) { this.PushLuck(I); };
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
