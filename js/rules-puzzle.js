// Finding, throwing, puzzles and luck, ported from SkillCheckSpot.cpp, SkillCheckThrow.cpp, SkillCheckPuzzle.cpp and SkillCheckNerve.cpp.
(function (SC) {
	'use strict';
	const { f, V, Btn, add, sub, mul, dot, cross, len, len2, dist, norm, clamp } = SC;
	const TWO_PI = f(6.28318530717), DEG = f(f(Math.PI) / 180), TINY = f(1e-4);
	const nearlyZero = a => Math.abs(a.X) <= TINY && Math.abs(a.Y) <= TINY;
	const absMax = a => Math.max(Math.abs(a.X), Math.abs(a.Y));
	const countBits = v => { let n = 0; for (v >>>= 0; v; v = (v & (v - 1)) >>> 0) ++n; return n; };

	// ------------------------------------------------------------------ odd one out

	SC.define('SkillCheckOddOne', {
		usesPointer: () => true,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Selected = 0; this.Round = 0; this.RoundTimeLeft = 1; this.bRevealing = false;
				this.Odd = 0; this.Base = this.Clock = this.Rest = 0;
			}
			GetCellCount() { return Math.max(2, this.D.Columns) * Math.max(1, this.D.Rows); }
			GetCellSize() { return f(1 / Math.max(this.D.Columns, this.D.Rows)); }
			GetRevealed() { return this.bRevealing || this.Phase === 'Finished' ? this.Odd : -1; }
			GetProgress() { return f(this.Result.Hits / Math.max(1, this.D.Rounds)); }
			GetCell(Index) {
				const C = Math.max(2, this.D.Columns), R = Math.max(1, this.D.Rows);
				const Step = this.GetCellSize();
				return V(.5 + (Index % C - (C - 1) * .5) * Step, .5 + (Math.trunc(Index / C) - (R - 1) * .5) * Step);
			}
			/** { Direction, Scale, Opening } */
			GetLook(Index) {
				const D = this.D;
				const By = Index === this.Odd ? Math.min(.5, f(f(D.Difference) * this.Size)) : 0;
				return {
					Direction: f(f(this.Base + f(f(this.Elapsed * f(D.SpinSpeed)) * this.Speed)) + (D.DifferBy === 'Turn' ? By : 0)),
					Scale: D.DifferBy === 'Size' ? f(1 - By) : 1,
					Opening: f(f(.2) * (D.DifferBy === 'Gap' ? f(1 + f(By * 2.5)) : 1)),
				};
			}
			OnBegin() { this.NewRound(); }
			NewRound() {
				const Count = this.GetCellCount();
				this.Odd = this.Random.RandRange(0, Count - 1);
				this.Base = this.Random.FRand();
				this.Selected = Math.min(Count - 1, Math.trunc(Count / 2));
				this.Clock = 0;
				this.RoundTimeLeft = 1;
				this.bRevealing = false;
			}
			Reveal() { this.bRevealing = true; this.Rest = f(.55); }
			OnStep(Dt) {
				if (this.bRevealing) { if ((this.Rest = f(this.Rest - Dt)) <= 0) { ++this.Round; this.NewRound(); } return; }
				this.Clock = f(this.Clock + Dt);
				const Limit = this.Params.Accessibility.bNoTimeLimits ? 0 : f(f(f(this.D.SecondsPerRound) / this.Speed) * f(this.Params.Modifiers.TimeScale));
				if (Limit <= 0) return;
				this.RoundTimeLeft = Math.max(0, f(1 - f(this.Clock / Limit)));
				if (this.RoundTimeLeft <= 0 && this.Miss()) this.Reveal();
			}
			OnPointer(Value) {
				const Near = f(this.GetCellSize() * f(.6));
				for (let i = 0; i < this.GetCellCount(); ++i) { const Off = absMax(sub(this.GetCell(i), Value)); if (Off < Near && (Off < f(Near * f(.84)) || this.Selected !== i)) { this.Selected = i; return; } }
			}
			OnButton(Button, bPressed) {
				if (!bPressed || this.bRevealing) return;
				const C = Math.max(2, this.D.Columns), Count = this.GetCellCount();
				switch (Button) {
				case Btn.Left: if (this.Selected % C > 0) --this.Selected; break;
				case Btn.Right: if (this.Selected % C < C - 1) ++this.Selected; break;
				case Btn.Up: if (this.Selected >= C) this.Selected -= C; break;
				case Btn.Down: if (this.Selected + C < Count) this.Selected += C; break;
				case Btn.Primary:
					if (this.Selected !== this.Odd) { if (this.Miss()) this.Reveal(); return; }
					this.Hit('', f(f(.4) + f(f(.6) * Math.min(1, f(this.RoundTimeLeft * f(1.6))))), f(.8));
					if (this.Result.Hits >= this.D.Rounds) this.Finish(true); else this.Reveal();
					break;
				default: break;
				}
			}
			OnAutoPlay(Dt) {
				if (this.bRevealing || this.Clock < f(.6)) return;
				this.SetPointer(this.GetCell(this.Odd));
				this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ pin tumblers

	SC.define('SkillCheckPins', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Pins = []; this.Selected = 0; this.bFeelsStiff = false;
				this.Stiff = 0; this.bLifting = false; this.PlayClock = this.TickClock = 0;
			}
			IsLifting() { return this.bLifting; }
			OnBegin() {
				const N = clamp(this.D.PinCount, 1, 8);
				for (let i = 0; i < N; ++i) this.Pins.push({ Lift: 0, Goal: f(.7), bSet: false });
				for (const P of this.Pins) P.Goal = f(this.Random.FRandRange(f(.48), f(.82)));
				this.ChooseStiff();
				// Somewhere else, so the first try is not already right.
				this.Selected = this.Pins.length > 1 ? (this.Stiff + this.Random.RandRange(1, this.Pins.length - 1)) % this.Pins.length : 0;
			}
			GetProgress() {
				let Done = 0;
				for (const P of this.Pins) if (P.bSet) ++Done;
				return f(Done / Math.max(1, this.Pins.length));
			}
			ChooseStiff() {
				const Left = [];
				for (let i = 0; i < this.Pins.length; ++i) if (!this.Pins[i].bSet) Left.push(i);
				if (Left.length) this.Stiff = Left[this.Random.RandRange(0, Left.length - 1)];
			}
			TooFar() {
				this.bLifting = false;
				if (!this.Miss()) return;
				if (this.D.bDropAllOnMistake) { for (const P of this.Pins) P.bSet = false; this.ChooseStiff(); }
			}
			OnStep(Dt) {
				const D = this.D;
				this.bFeelsStiff = false;
				for (let i = 0; i < this.Pins.length; ++i) {
					const P = this.Pins[i];
					if (P.bSet) continue;
					if (!this.bLifting || i !== this.Selected) { P.Lift = Math.max(0, f(P.Lift - f(Dt / f(.16)))); continue; }
					const bStiff = i === this.Stiff;
					const Before = P.Lift;
					P.Lift = Math.min(1, f(P.Lift + f(f(f(Dt * this.Speed) / f(D.LiftSeconds)) * (bStiff ? f(1 - f(D.Stiffness)) : 1))));
					if (!bStiff) continue;
					this.bFeelsStiff = D.bShowStiffness;
					if ((this.TickClock = f(this.TickClock + Dt)) > f(.07)) { this.TickClock = 0; this.Emit('Tick', '', .25); }
					if (Before < P.Goal && P.Lift >= P.Goal) this.Emit('Tick', '', 1);
					if (P.Lift >= 1) { this.TooFar(); return; }
				}
			}
			OnButton(Button, bPressed) {
				const bLift = Button === Btn.Primary || Button === Btn.Up;
				if (bLift && bPressed) { this.bLifting = !this.Pins[this.Selected].bSet; return; }
				if (bPressed) {
					if (this.bLifting) return;
					if (Button === Btn.Left) this.Selected = Math.max(0, this.Selected - 1);
					else if (Button === Btn.Right) this.Selected = Math.min(this.Pins.length - 1, this.Selected + 1);
					return;
				}
				if (!bLift || !this.bLifting) return;
				this.bLifting = false;
				const P = this.Pins[this.Selected];
				// A loose pin just drops back.
				if (this.Selected !== this.Stiff) return;
				const Band = SC.Band.Find(this.D.Bands, Math.abs(f(P.Lift - P.Goal)), this.Size);
				if (Band === -1) { if (P.Lift > P.Goal) this.TooFar(); return; }
				P.Lift = P.Goal;
				P.bSet = true;
				this.HitBand(this.D.Bands[Band]);
				if (this.GetProgress() >= 1) this.Finish(true); else this.ChooseStiff();
			}
			OnAutoPlay(Dt) {
				if (this.Selected !== this.Stiff) {
					if ((this.PlayClock = f(this.PlayClock + Dt)) < f(.14)) return;
					this.PlayClock = 0;
					this.Tap(this.Selected < this.Stiff ? Btn.Right : Btn.Left);
				}
				else if (this.Pins[this.Stiff].Lift < f(this.Pins[this.Stiff].Goal - f(.003))) this.Press(Btn.Primary);
				else this.Release(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ slice

	class SliceTarget {
		constructor() {
			this.Position = V(.5, .5); this.Direction = 0; this.Life = 1; this.bBomb = false;
			this.Id = 0; this.TossX = this.TossHeight = this.TossDrift = 0; this.Closest = 1;
			this.Entry = V(0, 0); this.bInside = false;
		}
		Way() { return V(f(Math.sin(f(this.Direction * TWO_PI))), -f(Math.cos(f(this.Direction * TWO_PI)))); }
	}
	/** FMath::PointDistToSegment. */
	const distToSegment = (P, A, B) => {
		const Segment = sub(B, A), Dot1 = dot(sub(P, A), Segment);
		if (Dot1 <= 0) return f(len(sub(P, A)));
		const Dot2 = dot(Segment, Segment);
		if (Dot2 <= Dot1) return f(len(sub(P, B)));
		return f(len(sub(P, add(A, mul(Segment, Dot1 / Dot2)))));
	};

	SC.define('SkillCheckSlice', {
		usesPointer: () => true,
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Cursor = V(.5, .5); this.Targets = []; this.Trail = [];
				this.Spawned = this.Resolved = 0; this.NextId = 1; this.PlayId = 0;
				this.SpawnLeft = this.TrailClock = 0;
			}
			GetRadius() { return f(f(f(this.D.TargetSize) * this.Size) * .5); }
			GetProgress() { return f(this.Resolved / Math.max(1, this.D.TargetCount)); }
			Spawn() {
				const D = this.D, Random = this.Random;
				const T = new SliceTarget();
				T.Id = this.NextId++;
				T.bBomb = Random.FRand() < f(D.BombChance);
				T.Direction = Random.RandRange(0, D.bDiagonals ? 7 : 3) / (D.bDiagonals ? 8 : 4);
				// Room to start the swipe outside it.
				const Margin = Math.min(f(.42), f(this.GetRadius() * f(1.45)));
				for (let Try = 0; Try < 30; ++Try) {
					// Unreal's compiler works out the second argument, Y, first.
					const Y = Random.FRandRange(Margin, f(1 - Margin)), X = Random.FRandRange(Margin, f(1 - Margin));
					T.Position = V(X, Y);
					if (!this.Targets.some(O => dist(O.Position, T.Position) < this.GetRadius() * 2.6)) break;
				}
				if (D.bTossed) {
					T.TossX = f(Random.FRandRange(.25, .75));
					T.TossDrift = f(Random.FRandRange(f(-.2), f(.2)));
					T.TossHeight = f(Random.FRandRange(f(.6), f(.8)));
					T.Position = V(T.TossX, 1.1);
				}
				this.Targets.push(T);
				if (!T.bBomb) ++this.Spawned;
			}
			/** Takes a target away. False once the check is over. */
			Resolve(Index, bGood, Closeness) {
				const D = this.D;
				const T = this.Targets[Index];
				this.Targets.splice(Index, 1);
				if (!T.bBomb) ++this.Resolved;
				if (bGood && !T.bBomb) {
					const Band = SC.Band.Find(D.Bands, f(Closeness * .5));
					if (Band === -1) this.Hit('Good', .5, .5); else this.HitBand(D.Bands[Band]);
				}
				else if (!this.Miss()) return false;
				if (this.Resolved < D.TargetCount) return true;
				this.Finish(true);
				return false;
			}
			OnStep(Dt) {
				const D = this.D;
				for (let i = this.Targets.length - 1; i >= 0; --i) {
					const T = this.Targets[i];
					T.Life = f(T.Life - f(f(Dt * this.Speed) / f(D.TargetSeconds)));
					if (D.bTossed) { const A = f(1 - T.Life); T.Position = V(f(T.TossX + f(T.TossDrift * f(A - .5))), 1.1 - f(f(f(4 * T.TossHeight) * A) * f(1 - A))); }
					if (T.Life > 0) continue;
					// Leaving a bomb alone is right.
					if (T.bBomb) { this.Targets.splice(i, 1); continue; }
					if (!this.Resolve(i, false, 1)) return;
				}
				this.SpawnLeft = f(this.SpawnLeft - Dt);
				if (this.Spawned < D.TargetCount && this.Targets.length < D.AtOnce + (D.BombChance > 0 ? 1 : 0) && this.SpawnLeft <= 0) { this.Spawn(); this.SpawnLeft = D.AtOnce > 1 || D.BombChance > 0 ? f(f(f(D.TargetSeconds) / this.Speed) * f(.4)) : f(.15); }
				if ((this.TrailClock = f(this.TrailClock + Dt)) > f(.012)) {
					this.TrailClock = 0;
					if (this.IsHeld(Btn.Primary)) this.Trail.push(this.Cursor); else if (this.Trail.length) this.Trail.shift();
					if (this.Trail.length > 14) this.Trail.shift();
				}
			}
			OnPointer(To) {
				const From = this.Cursor;
				this.Cursor = To;
				if (!this.IsRunning()) return;
				const bCutting = this.IsHeld(Btn.Primary);
				const R = this.GetRadius();
				const Move = sub(To, From);
				for (let i = this.Targets.length - 1; i >= 0; --i) {
					const T = this.Targets[i];
					if (!bCutting) { T.bInside = false; continue; }
					// The nearest this bit of the swipe comes to the middle.
					const Along = nearlyZero(Move) ? 0 : clamp(dot(sub(T.Position, From), Move) / len2(Move), 0, 1);
					const Away = dist(add(From, mul(Move, Along)), T.Position);
					if (Away <= R) {
						if (!T.bInside) {
							// Step back from the nearest point to where it crossed the edge.
							const Back = Math.min(Math.sqrt(Math.max(0, R * R - Away * Away)), len(Move) * Along);
							T.bInside = true;
							T.Entry = sub(add(From, mul(Move, Along)), mul(norm(Move), Back));
							T.Closest = 1;
						}
						T.Closest = Math.min(T.Closest, f(Away / R));
					}
					if (!T.bInside || dist(To, T.Position) <= R) continue;
					T.bInside = false;
					const Cut = sub(To, T.Entry);
					// A nick across the edge is not a cut.
					if (T.Closest > f(.92) || len(Cut) < R * .5) continue;
					const bWay = dot(norm(Cut), T.Way()) >= f(Math.cos(f(f(this.D.AngleTolerance) * DEG)));
					if (!this.Resolve(i, bWay, T.Closest)) return;
					i = Math.min(i, this.Targets.length);
				}
			}
			OnButton(Button, bPressed) {
				if (!bPressed || Button < Btn.Up || Button > Btn.Left || !this.D.bButtonsCut) return;
				const Way = (Button - Btn.Up) * .25;
				for (let i = 0; i < this.Targets.length; ++i) {
					if (this.Targets[i].bBomb || Math.abs(this.Targets[i].Direction - Way) > f(.01) || this.Targets[i].Position.Y > 1) continue;
					this.Resolve(i, true, f(.6));
					return;
				}
				this.Miss();
			}
			OnAutoPlay(Dt) {
				const R = this.GetRadius();
				const T = this.Targets.find(X => X.Id === this.PlayId);
				if (!T) {
					this.Release(Btn.Primary);
					this.PlayId = 0;
					// Something it can reach from outside, with no bomb in the way.
					for (const X of this.Targets) {
						const From = sub(X.Position, mul(mul(X.Way(), R), 1.3)), To = add(X.Position, mul(mul(X.Way(), R), 1.4));
						const bFits = Math.min(From.X, From.Y, To.X, To.Y) >= 0 && Math.max(From.X, From.Y, To.X, To.Y) <= 1;
						const bClear = !this.Targets.some(B => B.Id !== X.Id && distToSegment(B.Position, From, To) < R * 1.1);
						if (!X.bBomb && bFits && bClear) { this.PlayId = X.Id; break; }
					}
					return;
				}
				const bCutting = this.IsHeld(Btn.Primary);
				const Goal = bCutting ? add(T.Position, mul(mul(T.Way(), R), 1.4)) : sub(T.Position, mul(mul(T.Way(), R), 1.25));
				const To = sub(Goal, this.Cursor);
				const bThere = len(To) < .02;
				this.SetPointer(add(this.Cursor, mul(norm(To), Math.min(len(To), 3.2 * Dt))));
				if (!bThere) return;
				if (bCutting) { this.Release(Btn.Primary); this.PlayId = 0; } else this.Press(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ lob shot

	const Gravity = f(1.3), WallX = f(.3), Hand = () => V(.05, .05);

	SC.define('SkillCheckLob', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Ball = V(.05, .05); this.Angle = 30; this.Power = 0; this.bCharging = this.bFlying = false;
				this.Target = f(.7); this.WindNow = 0; this.Trail = [];
				this.Gravity = Gravity; this.WallX = WallX;
				this.Velocity = V(0, 0); this.Charge = 0; this.Home = f(.7); this.Rest = this.TrailClock = 0; this.bGood = false;
			}
			GetProgress() { return f(this.Result.Hits / Math.max(1, this.D.HitsRequired)); }
			OnBegin() { this.NextThrow(true); }
			NextThrow(bNewTarget) {
				const D = this.D, Random = this.Random;
				if (bNewTarget) {
					const Nearest = f(D.TargetNearest), Farthest = f(D.TargetFarthest);
					this.Home = f(Random.FRandRange(Math.min(Nearest, Farthest), Math.max(Nearest, Farthest)));
					if (D.TargetSpeed > 0) this.Home = Math.max(Math.min(this.Home, f(.85)), f(Nearest + f(.1)));
					// Unreal's compiler picks the side before the strength.
					const Way = Random.FRand() < .5 ? -1 : 1;
					this.WindNow = f(f(D.Wind) * Random.FRandRange(f(.6), 1) * Way);
				}
				this.Ball = Hand();
				this.bFlying = this.bCharging = this.bGood = false;
				this.Power = this.Charge = this.Rest = 0;
				this.Target = this.TargetAt(this.Elapsed);
			}
			TargetAt(Time) {
				const Pace = f(f(this.D.TargetSpeed) * this.Speed);
				return Pace > 0 ? f(this.Home + f(f(.1) * f(Math.sin(f(f(Time * Pace) / f(.1)))))) : this.Home;
			}
			Launch() {
				const Fast = f(f(.35) + f(this.Power * f(f(1.35) - f(.35)))), A = f(this.Angle * DEG);
				return mul(V(f(Math.cos(A)), f(Math.sin(A))), Fast);
			}
			/** Changes At and Move in place. */
			Fly(At, Move, Dt) {
				Move.X += this.WindNow * Dt; Move.Y += -Gravity * Dt;
				At.X += Move.X * Dt; At.Y += Move.Y * Dt;
			}
			/** The wall, or the ground. */
			Stops(Before, Now) {
				return Now.Y <= 0 || (this.D.WallHeight > 0 && Before.X < WallX && Now.X >= WallX && Now.Y < f(this.D.WallHeight));
			}
			GetPreview() {
				const Out = [];
				const At = Hand(), Move = this.Launch();
				for (let T = 0; T <= f(this.D.PreviewSeconds); T = f(T + f(.02))) {
					Out.push(V(At.X, At.Y));
					const Before = V(At.X, At.Y);
					this.Fly(At, Move, f(.02));
					if (this.Stops(Before, At)) break;
				}
				return Out;
			}
			OnStep(Dt) {
				const D = this.D;
				this.Target = this.TargetAt(this.Elapsed);
				if (this.Rest > 0) { if ((this.Rest = f(this.Rest - Dt)) <= 0) this.NextThrow(this.bGood); return; }
				if (!this.bFlying) {
					this.Angle = clamp(f(this.Angle + f(f(f(this.Axis.Y) * f(D.AngleSpeed)) * Dt)), 5, 85);
					if (!this.bCharging) return;
					// Up, and down again.
					this.Charge = f(this.Charge + f(f(Dt * this.Speed) / f(D.ChargeSeconds)));
					this.Power = f(1 - Math.abs(f(1 - f(SC.fmod(this.Charge, 2)))));
					return;
				}
				const Before = V(this.Ball.X, this.Ball.Y);
				this.Fly(this.Ball, this.Velocity, Dt);
				if ((this.TrailClock = f(this.TrailClock + Dt)) > f(.03)) { this.TrailClock = 0; this.Trail.push(V(this.Ball.X, this.Ball.Y)); }
				if (!this.Stops(Before, this.Ball)) return;
				const bWall = this.Ball.Y > 0;
				this.Ball.Y = Math.max(0, this.Ball.Y);
				this.Trail.push(V(this.Ball.X, this.Ball.Y));
				this.bFlying = false;
				this.Rest = f(.7);
				const Band = bWall ? -1 : SC.Band.Find(D.Bands, Math.abs(f(f(this.Ball.X) - this.Target)), this.Size);
				this.bGood = Band !== -1;
				if (!this.bGood) { this.Miss(); return; }
				this.HitBand(D.Bands[Band]);
				if (this.Result.Hits >= D.HitsRequired) this.Finish(true);
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || this.bFlying || this.Rest > 0) return;
				if (bPressed) { this.bCharging = true; this.Power = this.Charge = 0; return; }
				if (!this.bCharging) return;
				this.bCharging = false;
				this.bFlying = true;
				this.Ball = Hand();
				this.Velocity = this.Launch();
				this.Trail = [V(this.Ball.X, this.Ball.Y)];
				this.TrailClock = 0;
				this.Emit('Tick', '', this.Power);
			}
			OnAutoPlay(Dt) {
				const D = this.D;
				if (this.bFlying || this.Rest > 0) return;
				const Want = D.WallHeight > 0 ? 64 : 50;
				if (Math.abs(f(this.Angle - Want)) > .5) { this.SetAxis(V(0, this.Angle < Want ? 1 : -1)); return; }
				this.SetAxis(V(0, 0));
				if (!this.bCharging) { this.Press(Btn.Primary); return; }
				// Try the throw as it stands, and let go once it would land well.
				const At = Hand(), Move = this.Launch();
				for (let i = 1; i < 1200; ++i) {
					const Before = V(At.X, At.Y);
					this.Fly(At, Move, SC.STEP);
					if (!this.Stops(Before, At)) continue;
					const Room = Math.max(f(.008), f(f(f(SC.Band.Largest(D.Bands)) * this.Size) * f(.2)));
					if (At.Y <= 0 && Math.abs(f(f(At.X) - this.TargetAt(f(this.Elapsed + f(i * SC.STEP))))) < Room) this.Release(Btn.Primary);
					return;
				}
			}
		},
	});

	// ------------------------------------------------------------------ shared by the puzzles

	const Extra = (D, Difficulty) => SC.round(f(f(f(clamp(f(Difficulty), 0, 1) - .5) * 2) * D.HarderAdds));

	class GridInstance extends SC.Check {
		constructor(D, params) { super(D, params); this.Columns = this.Rows = 1; this.Selected = 0; this.MovesLeft = -1; }
		GetCellSize() { return f(1 / Math.max(this.Columns, this.Rows)); }
		GetCell(Index) {
			const Step = this.GetCellSize();
			return V(.5 + (Index % this.Columns - (this.Columns - 1) * .5) * Step, .5 + (Math.trunc(Index / this.Columns) - (this.Rows - 1) * .5) * Step);
		}
		OnPointer(Value) {
			for (let i = 0; i < this.Columns * this.Rows; ++i) if (absMax(sub(this.GetCell(i), Value)) <= this.GetCellSize() * .5) { this.Selected = i; return; }
		}
		/** Moves the selection. True if that is what the button was for. */
		Steer(Button) {
			switch (Button) {
			case Btn.Left: if (this.Selected % this.Columns > 0) --this.Selected; return true;
			case Btn.Right: if (this.Selected % this.Columns < this.Columns - 1) ++this.Selected; return true;
			case Btn.Up: if (this.Selected >= this.Columns) this.Selected -= this.Columns; return true;
			case Btn.Down: if (this.Selected + this.Columns < this.Columns * this.Rows) this.Selected += this.Columns; return true;
			default: return false;
			}
		}
	}

	// ------------------------------------------------------------------ connect the circuit

	class Tile {
		constructor() { this.bCorner = false; this.Turn = 0; this.bPowered = false; }
		/** Side 0 is up, then clockwise. */
		Opens(Side) { const Local = (Side - this.Turn + 8) % 4; return Local === 0 || Local === (this.bCorner ? 1 : 2); }
	}

	SC.define('SkillCheckCircuit', {
		usesPointer: () => true,
		Instance: class extends GridInstance {
			constructor(D, params) {
				super(D, params);
				this.Tiles = []; this.StartRow = this.EndRow = 0; this.Flow = -1; this.Wire = [];
				this.Path = []; this.Answer = []; this.FirstTurns = [];
				this.bSolved = false; this.Delay = this.PlayClock = 0;
			}
			IsFilled(Tile) { const At = this.Wire.indexOf(Tile); return At !== -1 && At < this.Flow; }
			GetProgress() { return this.bSolved ? 1 : Math.min(f(.99), f(this.Wire.length / Math.max(1, this.Path.length))); }
			OnBegin() {
				const D = this.D, Random = this.Random;
				this.TimeLimit = f(this.TimeLimit / this.Speed);
				const Columns = this.Columns = clamp(D.Columns + Extra(D, this.Params.Difficulty), 2, 9);
				const Rows = this.Rows = clamp(D.Rows, 2, 9);
				const { Tiles, Answer, Path } = this;
				for (let i = 0; i < Columns * Rows; ++i) { Tiles.push(new Tile()); Answer.push(-1); }
				for (const T of Tiles) T.bCorner = Random.FRand() < f(.6);

				// Cross one column at a time, moving up or down inside it.
				let Row = this.StartRow = Random.RandRange(0, Rows - 1);
				const Lay = (At, In, Out) => {
					Path.push(At);
					Tiles[At].bCorner = (In + 2) % 4 !== Out;
					for (let t = 0; t < 4; ++t) { Tiles[At].Turn = t; if (Tiles[At].Opens(In) && Tiles[At].Opens(Out)) { Answer[At] = t; break; } }
				};
				for (let c = 0; c < Columns; ++c) {
					let To = Random.RandRange(0, Rows - 1);
					// Never a plain straight line across.
					if (To === Row && c % 2 === 0) To = (Row + Random.RandRange(1, Rows - 1)) % Rows;
					const Way = To > Row ? 1 : -1;
					let In = 3;
					while (Row !== To) { Lay(Row * Columns + c, In, Way > 0 ? 2 : 0); In = Way > 0 ? 0 : 2; Row += Way; }
					Lay(Row * Columns + c, In, 1);
				}
				this.EndRow = Row;

				// Turn everything, until enough of it is wrong.
				for (let Try = 0; Try < 50; ++Try) {
					let Wrong = 0;
					for (let i = 0; i < Tiles.length; ++i) { Tiles[i].Turn = Random.RandRange(0, 3); if (Answer[i] !== -1) Wrong += (Tiles[i].Turn - Answer[i]) % (Tiles[i].bCorner ? 4 : 2) !== 0 ? 1 : 0; }
					this.Trace();
					if (!this.bSolved && Wrong * 2 >= Path.length) break;
				}
				for (const T of Tiles) this.FirstTurns.push(T.Turn);
				this.Selected = this.StartRow * Columns;
				this.Restart();
			}
			Restart() {
				const D = this.D, { Tiles, Answer } = this;
				let Needed = 0;
				for (let i = 0; i < Tiles.length; ++i) {
					Tiles[i].Turn = this.FirstTurns[i];
					if (Answer[i] !== -1) Needed += (Answer[i] - Tiles[i].Turn + 4) % (Tiles[i].bCorner ? 4 : 2);
				}
				this.MovesLeft = D.SpareTurns < 0 || D.bLinked ? -1 : Needed + D.SpareTurns;
				this.Flow = -1;
				this.Delay = f(f(D.FlowDelay) / this.Speed);
				this.Trace();
			}
			/** Follows the wire from the start. Each tile has two openings, so it never forks. */
			Trace() {
				const { Tiles, Columns, Rows } = this;
				for (const T of Tiles) T.bPowered = false;
				this.Wire = [];
				this.bSolved = false;
				let C = 0, R = this.StartRow, In = 3;
				while (C >= 0 && C < Columns && R >= 0 && R < Rows) {
					const T = Tiles[R * Columns + C];
					if (T.bPowered || !T.Opens(In)) return;
					T.bPowered = true;
					this.Wire.push(R * Columns + C);
					let Side = 0;
					while (Side === In || !T.Opens(Side)) ++Side;
					if (Side === 1 && C === Columns - 1 && R === this.EndRow) { this.bSolved = true; return; }
					C += Side === 1 ? 1 : Side === 3 ? -1 : 0;
					R += Side === 2 ? 1 : Side === 0 ? -1 : 0;
					In = (Side + 2) % 4;
				}
			}
			OnStep(Dt) {
				const D = this.D;
				if (D.FlowSeconds <= 0) return;
				if (this.Delay > 0) { if ((this.Delay = f(this.Delay - Dt)) <= 0) { this.Flow = 0; this.Emit('Warning'); } return; }
				const Before = Math.floor(this.Flow);
				this.Flow = f(this.Flow + f(f(Dt * this.Speed) / f(D.FlowSeconds)));
				if (Math.floor(this.Flow) !== Before) this.Emit('Tick', '', f(.4));
				if (this.Flow >= this.Wire.length && this.Miss()) this.Restart();
			}
			OnButton(Button, bPressed) {
				if (!bPressed || this.Steer(Button)) return;
				// The current holds on to tiles it has reached.
				if (this.IsFilled(this.Selected)) { this.Emit('Warning', '', f(.3)); return; }
				const { Tiles, Selected } = this;
				const By = Button === Btn.Primary ? 1 : 3;
				Tiles[Selected].Turn = (Tiles[Selected].Turn + By) % 4;
				if (this.D.bLinked && Selected % this.Columns < this.Columns - 1) Tiles[Selected + 1].Turn = (Tiles[Selected + 1].Turn + By) % 4;
				const Before = this.Wire.length;
				this.Trace();
				this.Emit('Tick', '', this.Wire.length > Before ? 1 : f(.3));
				if (this.bSolved) { this.FinishByTime(); return; }
				if (this.MovesLeft > 0 && --this.MovesLeft === 0 && this.Miss()) this.Restart();
			}
			OnAutoPlay(Dt) {
				if ((this.PlayClock = f(this.PlayClock + Dt)) < f(.17)) return;
				this.PlayClock = 0;
				// In path order, a linked turn only disturbs tiles still to come.
				for (const At of this.Path) {
					if ((this.Answer[At] - this.Tiles[At].Turn + 4) % (this.Tiles[At].bCorner ? 4 : 2) === 0) continue;
					this.SetPointer(this.GetCell(At));
					this.Tap(Btn.Primary);
					return;
				}
			}
		},
	});

	// ------------------------------------------------------------------ linked switches

	SC.define('SkillCheckSwitches', {
		usesPointer: () => true,
		Instance: class extends GridInstance {
			constructor(D, params) {
				super(D, params);
				this.Links = []; this.Lit = this.FirstLit = this.Solution = this.FirstSolution = 0; this.FirstMoves = 0; this.PlayClock = 0;
			}
			IsLit(Index) { return (this.Lit >>> Index & 1) === 1; }
			Flips(Index, Other) { return Index >= 0 && Index < this.Links.length && (this.Links[Index] >>> Other & 1) === 1; }
			GetProgress() { return f(countBits(this.Lit) / Math.max(1, this.Links.length)); }
			All() { return (1 << this.Links.length) - 1; }
			OnBegin() {
				const D = this.D, Random = this.Random;
				this.TimeLimit = f(this.TimeLimit / this.Speed);
				const Columns = this.Columns = clamp(D.Columns, 2, 5);
				const Rows = this.Rows = clamp(D.Rows, 2, 5);
				const N = Columns * Rows;
				for (let i = 0; i < N; ++i) {
					let Mask = 1 << i;
					if (D.bRandomLinks) while (countBits(Mask) < 3) Mask |= 1 << Random.RandRange(0, N - 1);
					else {
						if (i % Columns > 0) Mask |= 1 << (i - 1);
						if (i % Columns < Columns - 1) Mask |= 1 << (i + 1);
						if (i >= Columns) Mask |= 1 << (i - Columns);
						if (i + Columns < N) Mask |= 1 << (i + Columns);
					}
					this.Links.push(Mask);
				}
				// Start solved and press some switches; pressing them again is an answer.
				const Presses = clamp(D.Scramble + Extra(D, this.Params.Difficulty), 1, N);
				for (let Try = 0; Try < 50; ++Try) {
					this.FirstLit = this.All();
					this.FirstSolution = 0;
					while (countBits(this.FirstSolution) < Presses) {
						const Pick = Random.RandRange(0, N - 1);
						if (this.FirstSolution >>> Pick & 1) continue;
						this.FirstSolution |= 1 << Pick;
						this.FirstLit ^= this.Links[Pick];
					}
					if (this.FirstLit !== this.All()) break;
				}
				this.FirstMoves = D.SpareMoves < 0 ? -1 : Presses + D.SpareMoves;
				this.Selected = Math.trunc(N / 2);
				this.Restart();
			}
			Restart() {
				this.Lit = this.FirstLit;
				this.Solution = this.FirstSolution;
				this.MovesLeft = this.FirstMoves;
			}
			OnButton(Button, bPressed) {
				if (!bPressed || this.Steer(Button) || Button !== Btn.Primary) return;
				const Before = countBits(this.Lit);
				this.Lit ^= this.Links[this.Selected];
				this.Solution ^= 1 << this.Selected;
				this.Emit('Tick', '', countBits(this.Lit) > Before ? f(.9) : f(.3));
				if (this.Lit === this.All()) { this.FinishByTime(); return; }
				if (this.MovesLeft > 0 && --this.MovesLeft === 0 && this.Miss()) this.Restart();
			}
			OnAutoPlay(Dt) {
				if ((this.PlayClock = f(this.PlayClock + Dt)) < f(.55) || !this.Solution) return;
				this.PlayClock = 0;
				this.SetPointer(this.GetCell(31 - Math.clz32(this.Solution & -this.Solution)));
				this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ untangle

	const Side = (A, B, C) => cross(sub(B, A), sub(C, A));
	const Cross = (A, B, C, D) => Side(A, B, C) * Side(A, B, D) < 0 && Side(C, D, A) * Side(C, D, B) < 0;
	const Distance = (P, A, B) => {
		const Along = sub(B, A);
		const T = nearlyZero(Along) ? 0 : clamp(dot(sub(P, A), Along) / len2(Along), 0, 1);
		return dist(P, add(A, mul(Along, T)));
	};
	/** Two wires get in each other's way if they cross, or if one runs over an end of the other. */
	const Clash = (P, A, B, Room) => {
		if (A.X !== B.X && A.X !== B.Y && A.Y !== B.X && A.Y !== B.Y && Cross(P[A.X], P[A.Y], P[B.X], P[B.Y])) return true;
		if (B.X !== A.X && B.X !== A.Y && Distance(P[B.X], P[A.X], P[A.Y]) < Room) return true;
		if (B.Y !== A.X && B.Y !== A.Y && Distance(P[B.Y], P[A.X], P[A.Y]) < Room) return true;
		if (A.X !== B.X && A.X !== B.Y && Distance(P[A.X], P[B.X], P[B.Y]) < Room) return true;
		if (A.Y !== B.X && A.Y !== B.Y && Distance(P[A.Y], P[B.X], P[B.Y]) < Room) return true;
		return false;
	};

	SC.define('SkillCheckUntangle', {
		usesPointer: () => true,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Points = []; this.Wires = []; this.Crossed = []; this.Cursor = V(.5, .5); this.Dragged = -1; this.DragsLeft = -1;
				this.Answer = []; this.First = []; this.Locked = 0; this.MostCrossed = 1; this.DragsAtStart = -1;
				this.PlayClock = 0; this.bMoved = false;
			}
			IsLocked(Point) { return Point < this.Locked; }
			OnBegin() {
				const D = this.D, Random = this.Random;
				this.TimeLimit = f(this.TimeLimit / this.Speed);
				const N = clamp(D.Points + Extra(D, this.Params.Difficulty), 4, 16);
				this.Locked = clamp(D.LockedPoints, 0, N - 2);

				// Begin with the answer: points well apart, joined by wires that do not cross.
				let Apart = .8 / Math.sqrt(N);
				const Answer = this.Answer, Wires = this.Wires;
				while (Answer.length < N) {
					let Try = 0;
					for (; Try < 60; ++Try) {
						// Unreal's compiler works out the second argument, Y, first.
						const Y = Random.FRandRange(f(.08), f(.92)), X = Random.FRandRange(f(.08), f(.92));
						const P = V(X, Y);
						if (Answer.some(O => dist(O, P) < Apart)) continue;
						Answer.push(P);
						break;
					}
					if (Try === 60) { Answer.length = 0; Apart *= .93; }
				}
				const Pairs = [];
				for (let a = 0; a < N; ++a) for (let b = a + 1; b < N; ++b) Pairs.push({ X: a, Y: b });
				// StableSort in the C++, and sort is stable here too.
				Pairs.sort((A, B) => len2(sub(Answer[A.X], Answer[A.Y])) - len2(sub(Answer[B.X], Answer[B.Y])));
				// First the shortest wires that join everything, then some more.
				const Group = [];
				for (let i = 0; i < N; ++i) Group.push(i);
				const Fits = W => !Wires.some(O => O.X === W.X && O.Y === W.Y) && !Wires.some(O => Clash(Answer, O, W, .045));
				for (const W of Pairs) {
					if (Group[W.X] === Group[W.Y]) continue;
					const Old = Group[W.Y], New = Group[W.X];
					for (let i = 0; i < N; ++i) if (Group[i] === Old) Group[i] = New;
					Wires.push(W);
				}
				let More = D.ExtraWires;
				for (const W of Pairs) if (More > 0 && Fits(W)) { Wires.push(W); --More; }

				// Then put the loose points round a circle in some other order, tangled enough to be worth it.
				let Best = -1;
				for (let Try = 0; Try < 40; ++Try) {
					const Order = [];
					for (let i = this.Locked; i < N; ++i) Order.push(i);
					for (let i = Order.length - 1; i > 0; --i) { const j = Random.RandRange(0, i), Was = Order[i]; Order[i] = Order[j]; Order[j] = Was; }
					this.Points = Answer.slice();
					for (let i = 0; i < Order.length; ++i) { const A = f(f(TWO_PI * i) / Order.length); this.Points[Order[i]] = V(.5 + .42 * f(Math.sin(A)), .5 - .42 * f(Math.cos(A))); }
					const Now = this.Check();
					if (Now > Best) { Best = Now; this.First = this.Points.slice(); }
				}
				this.MostCrossed = Math.max(1, Best);
				this.DragsAtStart = D.DragLimit > 0 ? Math.max(D.DragLimit, N - this.Locked) : -1;
				this.Restart();
			}
			Restart() {
				this.Points = this.First.slice();
				this.Dragged = -1;
				this.DragsLeft = this.DragsAtStart;
				this.Check();
			}
			/** Marks the crossed wires and counts them. */
			Check() {
				const { Wires, Points } = this;
				const Crossed = this.Crossed = Wires.map(() => false);
				for (let a = 0; a < Wires.length; ++a) for (let b = a + 1; b < Wires.length; ++b) if (Clash(Points, Wires[a], Wires[b], .03)) Crossed[a] = Crossed[b] = true;
				let Count = 0;
				for (const b of Crossed) if (b) ++Count;
				// Points piled on top of each other are not untangled.
				for (let a = 0; a < Points.length; ++a) for (let b = a + 1; b < Points.length; ++b) if (dist(Points[a], Points[b]) < .05) ++Count;
				return Count;
			}
			GetProgress() {
				let Count = 0;
				for (const b of this.Crossed) if (b) ++Count;
				return clamp(f(1 - f(Count / this.MostCrossed)), 0, 1);
			}
			/** The point that would be picked up now, or -1. */
			GetNearest() {
				let Best = -1;
				let Away = .07 * clamp(this.Size, f(.8), 1.5);
				for (let i = this.Locked; i < this.Points.length; ++i) { const A = dist(this.Points[i], this.Cursor); if (A < Away) { Away = A; Best = i; } }
				return Best;
			}
			Move(To) {
				this.Cursor = To;
				if (this.Dragged === -1) return;
				this.Points[this.Dragged] = V(clamp(To.X, .03, .97), clamp(To.Y, .03, .97));
				this.bMoved = true;
				this.Check();
			}
			OnPointer(Value) { this.Move(Value); }
			OnStep(Dt) {
				const Stick = f(this.D.StickSpeed);
				if (!nearlyZero(this.Axis)) this.Move(V(clamp(this.Cursor.X + this.Axis.X * Stick * Dt, 0, 1), clamp(this.Cursor.Y - this.Axis.Y * Stick * Dt, 0, 1)));
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary) return;
				if (bPressed) { this.Dragged = this.GetNearest(); this.bMoved = false; if (this.Dragged !== -1) this.Emit('Tick', '', f(.3)); return; }
				if (this.Dragged === -1) return;
				this.Dragged = -1;
				if (!this.bMoved) return;
				if (this.Check() === 0) { this.FinishByTime(); return; }
				this.Emit('Tick', '', f(f(.4) + f(f(.6) * this.GetProgress())));
				if (this.DragsLeft > 0 && --this.DragsLeft === 0 && this.Miss()) this.Restart();
			}
			OnAutoPlay(Dt) {
				if (this.Dragged !== -1) {
					const To = sub(this.Answer[this.Dragged], this.Cursor);
					this.SetPointer(add(this.Cursor, mul(norm(To), Math.min(len(To), 1.5 * Dt))));
					if (len(To) < .001) { this.Release(Btn.Primary); this.PlayClock = 0; }
					return;
				}
				if ((this.PlayClock = f(this.PlayClock + Dt)) < f(.15)) return;
				for (let i = this.Locked; i < this.Points.length; ++i) {
					if (dist(this.Points[i], this.Answer[i]) < .004) continue;
					this.SetPointer(this.Points[i]);
					this.Press(Btn.Primary);
					return;
				}
			}
		},
	});

	// ------------------------------------------------------------------ dice roll

	SC.define('SkillCheckDice', {
		usesLuck: () => true,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				/** Ready, Rolling or Landed. */
				this.Stage = 'Ready';
				this.Faces = []; this.Dropped = []; this.Roll = 0; this.NudgeCenter = f(.6); this.bNudged = false; this.Nudge = 0; this.Bonus = 0; this.TargetNumber = 0;
				this.Final = []; this.FinalDropped = []; this.Clock = this.Rest = 0;
			}
			GetProgress() { return this.Stage === 'Ready' ? 0 : this.Stage === 'Rolling' ? f(this.Roll * f(.9)) : 1; }
			OnBegin() {
				const D = this.D;
				this.Bonus = D.Bonus + this.Params.Modifiers.RollBonus;
				this.TargetNumber = D.TargetNumber + SC.round(f(f(f(f(this.Params.Difficulty) - .5) * 2) * D.HarderAdds));
				this.GetReady();
			}
			Throw() {
				const Out = [];
				for (let i = 0; i < clamp(this.D.DiceCount, 1, 5); ++i) Out.push(this.Random.RandRange(1, Math.max(2, this.D.Sides)));
				return Out;
			}
			GetReady() {
				const Sum = L => { let S = 0; for (const v of L) S += v; return S; };
				this.Stage = 'Ready';
				this.NudgeCenter = f(this.Random.FRandRange(f(.45), f(.85)));
				this.Nudge = 0;
				this.bNudged = false;
				this.Roll = this.Clock = 0;
				// Decided now, so nothing the player does later can change the luck.
				this.Final = this.Throw();
				this.FinalDropped = [];
				if (this.D.RollMode !== 'Normal') {
					this.FinalDropped = this.Throw();
					if ((Sum(this.FinalDropped) > Sum(this.Final)) === (this.D.RollMode === 'Advantage')) { const Was = this.Final; this.Final = this.FinalDropped; this.FinalDropped = Was; }
				}
				this.Faces = this.Final.map(() => Math.max(2, this.D.Sides));
				this.Dropped = [];
			}
			GetTotal() {
				let Sum = this.Bonus + this.Nudge;
				for (const F of this.Faces) Sum += F;
				return Sum;
			}
			/** Whether what is showing would pass. */
			WouldPass() {
				if (this.Faces.length === 1 && this.D.bExtremesDecide) { if (this.Faces[0] === 1) return false; if (this.Faces[0] >= Math.max(2, this.D.Sides)) return true; }
				return this.GetTotal() >= this.TargetNumber;
			}
			/** The chance of passing from 0 to 1, with a nudge of this size. */
			GetChance(WithNudge) {
				const N = clamp(this.D.DiceCount, 1, 5), S = Math.max(2, this.D.Sides);
				// How likely each sum is, adding one die at a time.
				let Chance = [1];
				for (let d = 0; d < N; ++d) {
					const Next = new Array(Chance.length + S).fill(0);
					for (let a = 0; a < Chance.length; ++a) for (let n = 1; n <= S; ++n) Next[a + n] += Chance[a] / S;
					Chance = Next;
				}
				const Need = this.TargetNumber - this.Bonus - WithNudge;
				let Pass = 0;
				for (let a = Math.max(0, Need); a < Chance.length; ++a) Pass += Chance[a];
				if (N === 1 && this.D.bExtremesDecide) Pass = clamp(Pass, 1 / S, 1 - 1 / S);
				switch (this.D.RollMode) {
				case 'Advantage': return f(1 - (1 - Pass) * (1 - Pass));
				case 'Disadvantage': return f(Pass * Pass);
				default: return f(clamp(Pass, 0, 1));
				}
			}
			OnStep(Dt) {
				const D = this.D;
				if (this.Stage === 'Rolling') {
					this.Roll = Math.min(1, f(this.Roll + f(f(Dt * this.Speed) / f(D.RollSeconds))));
					// Faces flicker by, slower and slower. This is only for show, so it does not touch the random numbers.
					if ((this.Clock = f(this.Clock + Dt)) > f(f(.05) + f(f(f(.16) * this.Roll) * this.Roll))) {
						this.Clock = 0;
						const S = Math.max(2, D.Sides), { Faces, Dropped } = this;
						for (let i = 0; i < Faces.length; ++i) Faces[i] = 1 + (Faces[i] + Math.trunc(S / 3) + 1 + i) % S;
						for (let i = 0; i < Dropped.length; ++i) Dropped[i] = 1 + (Dropped[i] + Math.trunc(S / 2) + i) % S;
						this.Emit('Tick', '', f(.2));
					}
					if (this.Roll < 1) return;
					this.Stage = 'Landed';
					this.Faces = this.Final.slice();
					this.Dropped = this.FinalDropped.slice();
					this.Rest = f(1.1);
					this.Emit('Tick', '', this.WouldPass() ? 1 : f(.4));
				}
				else if (this.Stage === 'Landed') {
					// The result stays on show for a moment. The clock does not run out meanwhile.
					if (this.TimeLimit > 0) this.TimeLimit = f(this.TimeLimit + Dt);
					if ((this.Rest = f(this.Rest - Dt)) > 0) return;
					if (this.WouldPass()) { this.Hit('', clamp(f(f(.6) + f(f(.08) * (this.GetTotal() - this.TargetNumber))), f(.3), 1)); this.Finish(true); }
					else if (this.Miss()) this.GetReady();
				}
			}
			OnButton(Button, bPressed) {
				const D = this.D;
				if (Button !== Btn.Primary || !bPressed) return;
				if (this.Stage === 'Ready') {
					this.Stage = 'Rolling';
					if (this.FinalDropped.length) this.Dropped = this.Faces.slice();
					return;
				}
				// One try at the nudge.
				if (this.Stage !== 'Rolling' || this.bNudged || D.PerfectNudge + D.GoodNudge <= 0) return;
				this.bNudged = true;
				const Away = Math.abs(f(this.Roll - this.NudgeCenter));
				this.Nudge = Away <= f(f(f(D.PerfectSize) * this.Size) * .5) ? D.PerfectNudge : Away <= f(f(f(D.GoodSize) * this.Size) * .5) ? D.GoodNudge : 0 - D.BadNudge;
				this.Emit(this.Nudge > 0 ? 'Hit' : 'Warning', this.Nudge > 0 ? (this.Nudge >= D.PerfectNudge ? 'Perfect' : 'Good') : '', this.Nudge >= D.PerfectNudge ? 1 : f(.6));
			}
			OnAutoPlay(Dt) {
				if (this.Stage === 'Ready' ? this.Elapsed > f(.4) : this.Stage === 'Rolling' && !this.bNudged && this.Roll >= this.NudgeCenter) this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ push your luck

	SC.define('SkillCheckPushLuck', {
		usesLuck: () => true,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Reward = this.Banked = 0; this.TriesLeft = 0; this.Climbing = 0; this.bShaking = this.bResting = this.bBust = false;
				this.BustAt = 1; this.Rest = this.Shaking = 0;
			}
			GetRewardAt(Seconds) { return f(f(this.D.StartReward) * f(Math.exp(Math.min(20, f(f(f(this.D.ClimbPerSecond) * this.Speed) * f(Seconds)))))); }
			GetProgress() { return clamp(f(this.Banked / Math.max(1, this.D.Goal)), 0, 1); }
			OnBegin() {
				this.TriesLeft = Math.max(1, this.D.Tries);
				this.Next();
			}
			Next() {
				this.Climbing = this.Shaking = 0;
				this.Reward = this.GetRewardAt(0);
				this.bShaking = this.bResting = this.bBust = false;
				// The danger rises steadily, so an early bust is rare but a long climb is a real risk.
				this.BustAt = f(Math.max(f(.7), f(Math.sqrt(f(f(-2 * f(Math.log(Math.max(TINY, this.Random.FRand())))) / f(this.D.Danger))))) / this.Speed);
			}
			EndTry(bTaken) {
				const D = this.D;
				--this.TriesLeft;
				this.bResting = true;
				this.bShaking = false;
				this.bBust = !bTaken;
				this.Rest = f(.9);
				if (bTaken) {
					// Worth more the closer it came to busting.
					const Nerve = clamp(f(this.Climbing / this.BustAt), 0, 1);
					this.Banked = f(this.Banked + Math.floor(f(this.Reward + .5)));
					this.Hit('', Nerve, Nerve);
					if (this.Banked >= D.Goal) { this.Finish(true); return; }
				}
				else {
					if (D.bLoseEverything) this.Banked = 0;
					if (!this.Miss()) return;
				}
				if (this.TriesLeft <= 0) this.Finish(false);
			}
			OnStep(Dt) {
				if (this.bResting) { if ((this.Rest = f(this.Rest - Dt)) <= 0) this.Next(); return; }
				const Before = Math.floor(this.Climbing * 4);
				this.Climbing = f(this.Climbing + Dt);
				this.Reward = this.GetRewardAt(this.Climbing);
				if (Math.floor(this.Climbing * 4) !== Before) this.Emit('Tick', '', Math.min(1, f(this.Climbing * f(.2))));
				const Warning = f(f(this.D.WarningSeconds) * Math.min(f(1.4), this.Size));
				if (!this.bShaking && Warning > 0 && this.Climbing >= f(this.BustAt - Warning)) { this.bShaking = true; this.Emit('Warning'); }
				if (this.bShaking) this.Shaking = f(this.Shaking + Dt);
				if (this.Climbing >= this.BustAt) this.EndTry(false);
			}
			OnButton(Button, bPressed) {
				if (Button === Btn.Primary && bPressed && !this.bResting) this.EndTry(true);
			}
			OnAutoPlay(Dt) {
				if (this.bResting) return;
				// With a warning it waits for it, at a human pace. Without one it settles for a fair amount.
				const bEnough = f(this.Banked + this.Reward) >= this.D.Goal;
				if (bEnough || (this.D.WarningSeconds > 0 ? this.Shaking > f(.2) : f(this.Climbing * this.Speed) > f(1.9))) this.Tap(Btn.Primary);
			}
		},
	});
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
