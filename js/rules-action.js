// Checks about acting at the right moment, a steady hand and answering signals, ported from SkillCheckReflex.cpp,
// SkillCheckHandling.cpp and SkillCheckSignals.cpp. FRandRange gives a double in Unreal, so its results stay unrounded until stored.
(function (SC) {
	'use strict';
	const { f, V, Btn, clamp, add, sub, mul, dist, len, norm } = SC;
	const { min, max, abs, floor } = Math;
	const Largest = Bands => f(SC.Band.Largest(Bands));
	/** FVector2D(FRandRange, FRandRange). Unreal's compiler works out the last argument first, so Y is drawn before X. */
	const RandV = (R, a, b) => { const Y = R.FRandRange(a, b); return V(R.FRandRange(a, b), Y); };
	const Swap = (list, a, b) => { const t = list[a]; list[a] = list[b]; list[b] = t; };
	const swapped = a => V(a.Y, a.X);

	/** USkillCheckNotes::LaneButton. */
	const Lanes = [[Btn.Left, Btn.Right], [Btn.Left, Btn.Down, Btn.Right], [Btn.Left, Btn.Down, Btn.Up, Btn.Right]];
	function LaneButton(Lane, LaneCount) {
		if (LaneCount <= 1) return Btn.Primary;
		Lane = clamp(Lane, 0, min(LaneCount, 4) - 1);
		return Lanes[min(LaneCount, 4) - 2][Lane];
	}

	// ------------------------------------------------------------------ reels

	class Reel {
		constructor() { this.Strip = []; this.Position = 0; this.Goal = 0; this.bStopped = false; this.bBraking = false; this.Velocity = 0; }
		GoalSymbol() { return this.Goal >= 0 && this.Goal < this.Strip.length ? this.Strip[this.Goal] : 0; }
		Off(From) {
			const N = max(1, this.Strip.length), D = f(f(f(this.Goal - From) + N * 4) % N);
			return D > N * .5 ? f(D - N) : D;
		}
	}

	SC.define('SkillCheckReels', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Reels = []; this.Current = 0; }
			GetProgress() { return this.Current / max(1, this.Reels.length); }
			FullSpeed(Index) {
				const D = this.D;
				return f(f(f(D.SymbolsPerSecond) * this.Speed) * f(Math.pow(f(D.SpeedPerReel), Index))) * (D.bAlternateDirection && Index % 2 ? -1 : 1);
			}
			OnBegin() {
				const D = this.D, Random = this.Random;
				const N = clamp(D.SymbolsPerReel, 2, 8), Wanted = Random.RandRange(0, N - 1);
				for (let r = 0; r < clamp(D.ReelCount, 1, 6); ++r) {
					const R = new Reel();
					this.Reels.push(R);
					for (let i = 0; i < N; ++i) R.Strip.push(i);
					for (let i = N - 1; i > 0; --i) Swap(R.Strip, i, Random.RandRange(0, i));
					R.Goal = R.Strip.indexOf(D.bSameSymbol ? Wanted : (Wanted + r) % N);
					R.Position = f(Random.FRandRange(0, N));
					R.Velocity = this.FullSpeed(r);
				}
			}
			OnStep(Dt) {
				const Brake = f(this.D.BrakeSeconds);
				for (let r = 0; r < this.Reels.length; ++r) {
					const R = this.Reels[r];
					if (R.bStopped) continue;
					const Full = this.FullSpeed(r), N = R.Strip.length;
					if (R.bBraking) R.Velocity = f(SC.interpConstantTo(R.Velocity, 0, 1, f(f(abs(Full) / max(Dt, Brake)) * Dt)));
					R.Position = f(f(f(R.Position + f(R.Velocity * Dt)) + N) % N);
					if (R.bBraking && abs(R.Velocity) <= f(1e-4)) { this.Settle(); if (!this.IsRunning()) return; }
				}
			}
			Settle() {
				const D = this.D, R = this.Reels[this.Current];
				const Away = abs(R.Off(R.Position));
				// Past half a symbol the next one is on the line, however forgiving the bands are.
				const Band = Away > .5 ? -1 : SC.Band.Find(D.Bands, Away, this.Size);
				R.bBraking = false;
				if (Band === -1) { R.Velocity = this.FullSpeed(this.Current); this.Miss(); return; }
				R.bStopped = true;
				this.HitBand(D.Bands[Band]);
				if (++this.Current >= this.Reels.length) this.Finish(true);
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || !bPressed || this.Reels[this.Current].bBraking) return;
				if (this.D.BrakeSeconds > 0) { this.Reels[this.Current].bBraking = true; this.Emit('Tick', '', .4); }
				else this.Settle();
			}
			OnAutoPlay(Dt) {
				const R = this.Reels[this.Current];
				if (R.bBraking) return;
				const Vel = this.FullSpeed(this.Current), RunOn = f(f(Vel * f(this.D.BrakeSeconds)) * .5);
				if (abs(R.Off(f(R.Position + RunOn))) <= max(f(.02), f(abs(Vel) * Dt))) this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ parry

	const Sides = [Btn.Left, Btn.Right, Btn.Up, Btn.Down];
	const Turn = f(.62);

	SC.define('SkillCheckParry', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Attacks = []; }
			Judges(A, Button) { return Button === (A.bDodge ? Btn.Primary : A.Direction); }
			OnBegin() {
				const D = this.D, Random = this.Random, Attacks = this.Attacks;
				const Count = clamp(D.Directions, 2, 4);
				let T = f(.15), Last = -1, Side = -1;
				for (let Real = 0; Real < max(1, D.Attacks);) {
					const A = { Direction: Btn.Up, Start: 0, Impact: 0, bDodge: false, bDone: false, bHit: false, bFeint: false };
					// Feints come on top, and never two in a row.
					A.bFeint = Attacks.length > 0 && !Attacks[Attacks.length - 1].bFeint && Random.FRand() < f(D.FeintChance);
					A.bDodge = !A.bFeint && Random.FRand() < f(D.DodgeChance);
					// When attacks overlap, two from one side would hide each other.
					Side = D.GapSeconds < 0 && Side >= 0 ? (Side + Random.RandRange(1, Count - 1)) % Count : Random.RandRange(0, Count - 1);
					A.Direction = Sides[Side];
					const Shortest = f(D.ShortestWindUp), WindUp = f(Random.FRandRange(Shortest, max(Shortest, f(D.LongestWindUp))) / this.Speed);
					A.Impact = max(f(T + WindUp), f(Last + f(.36)));
					A.Start = f(A.Impact - WindUp);
					Last = A.Impact;
					T = f(A.Impact + f(f(D.GapSeconds) / this.Speed));
					Attacks.push(A);
					Real += A.bFeint ? 0 : 1;
				}
			}
			/** How close an attack is, from 0 to 1. Below 0 when there is nothing to see. */
			GetReach(Index) {
				if (!(Index >= 0 && Index < this.Attacks.length)) return -1;
				const A = this.Attacks[Index];
				const T = f(f(this.Elapsed - A.Start) / max(f(.01), f(A.Impact - A.Start)));
				if (A.bDone || T < 0) return -1;
				return !A.bFeint ? min(T, 1) : T < Turn ? T : max(0, f(Turn * f(1 - f(f(T - Turn) / f(1 - Turn)))));
			}
			GetProgress() {
				let Done = 0;
				for (const A of this.Attacks) if (A.bDone) ++Done;
				return Done / max(1, this.Attacks.length);
			}
			CheckDone() { if (this.IsRunning() && !this.Attacks.some(A => !A.bDone)) this.Finish(true); }
			OnStep(Dt) {
				const Late = f(f(Largest(this.D.Bands) * this.Size) * .5);
				for (const A of this.Attacks) {
					if (A.bDone || this.Elapsed < f(A.Impact + (A.bFeint ? 0 : Late))) continue;
					A.bDone = true;
					if (!A.bFeint && !this.Miss()) return;
				}
				this.CheckDone();
			}
			OnButton(Button, bPressed) {
				const D = this.D, Elapsed = this.Elapsed;
				if (!bPressed || Button === Btn.Secondary || (Button === Btn.Primary && D.DodgeChance <= 0)) return;
				let Best = null, Soonest = null;
				for (const A of this.Attacks) {
					if (A.bDone || Elapsed < A.Start) continue;
					if (!A.bFeint && (!Soonest || A.Impact < Soonest.Impact)) Soonest = A;
					if (!A.bFeint && this.Judges(A, Button) && (!Best || abs(f(A.Impact - Elapsed)) < abs(f(Best.Impact - Elapsed)))) Best = A;
				}
				const Band = Best ? SC.Band.Find(D.Bands, abs(f(Best.Impact - Elapsed)), this.Size) : -1;
				if (Band !== -1) { Best.bDone = Best.bHit = true; this.HitBand(D.Bands[Band]); }
				// The wrong side or the wrong moment: the blow gets through, and it costs only once.
				else { if (Soonest) Soonest.bDone = true; if (!this.Miss()) return; }
				this.CheckDone();
			}
			OnAutoPlay(Dt) {
				for (const A of this.Attacks) if (!A.bDone && !A.bFeint && this.Elapsed >= f(A.Impact - Dt)) { this.Tap(A.bDodge ? Btn.Primary : A.Direction); return; }
			}
		},
	});

	// ------------------------------------------------------------------ keep them up

	class Ball {
		constructor() { this.Flight = 0; this.Seconds = 1; }
		SecondsLeft() { return f(f(1 - this.Flight) * this.Seconds); }
		/** 0 on the ground; a longer flight goes higher. */
		static HeightAt(Flight, Seconds) { return 4 * Flight * (1 - Flight) * Seconds; }
		HeightAt(Flight, Seconds) { return Ball.HeightAt(Flight, Seconds); }
	}

	SC.define('SkillCheckJuggle', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Balls = []; }
			GetProgress() { return this.Result.Hits / max(1, this.D.HitsRequired); }
			HeightAt(Flight, Seconds) { return Ball.HeightAt(Flight, Seconds); }
			LaneButton(Lane, LaneCount) { return LaneButton(Lane, LaneCount); }
			Throw(B) {
				const D = this.D, Variation = f(D.FlightVariation);
				B.Flight = 0;
				B.Seconds = f(max(f(.3), f(f(D.FlightSeconds) / this.Speed) * this.Random.FRandRange(f(1 - Variation), f(1 + Variation)) * f(Math.pow(f(D.FlightPerHit), this.Result.Hits))));
			}
			OnBegin() {
				const Balls = this.Balls, Num = clamp(this.D.BallCount, 1, 4);
				for (let i = 0; i < Num; ++i) Balls.push(new Ball());
				const Shift = this.Random.RandRange(0, Num - 1);
				for (let i = 0; i < Num; ++i) {
					this.Throw(Balls[i]);
					// Already in the air, one after another.
					Balls[i].Flight = f(.5 - f(f(f(.42) * ((i + Shift) % Num)) / Num));
				}
			}
			OnStep(Dt) {
				for (const B of this.Balls) {
					B.Flight = f(B.Flight + f(Dt / B.Seconds));
					if (B.Flight < 1) continue;
					this.Throw(B);
					if (!this.Miss()) return;
				}
			}
			OnButton(Button, bPressed) {
				if (!bPressed) return;
				const D = this.D, Balls = this.Balls;
				for (let i = 0; i < Balls.length; ++i) {
					if (LaneButton(i, Balls.length) !== Button) continue;
					const Band = SC.Band.Find(D.Bands, Balls[i].SecondsLeft(), f(this.Size * 2));
					if (Band === -1) { this.Miss(); return; }
					this.HitBand(D.Bands[Band]);
					if (this.Result.Hits >= D.HitsRequired) { this.Finish(true); return; }
					this.Throw(Balls[i]);
					return;
				}
			}
			OnAutoPlay(Dt) {
				const Balls = this.Balls, When = min(f(.1), f(f(Largest(this.D.Bands) * this.Size) * .5));
				for (let i = 0; i < Balls.length && this.IsRunning(); ++i) if (Balls[i].SecondsLeft() < When) this.Tap(LaneButton(i, Balls.length));
			}
		},
	});

	// ------------------------------------------------------------------ risky reload

	const ReloadNames = [{ Grade: 'Perfect', Size: 0, Score: .95 }, { Grade: 'Good', Size: 0, Score: .6 }, { Grade: 'Safe', Size: 0, Score: 0 }];

	SC.define('SkillCheckReload', {
		getBands: () => ReloadNames,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Fill = 0; this.RiskyFrom = 0; this.RiskyTo = 0; this.SafeFrom = 1; this.Jam = 0; this.bLoaded = false; this.Rest = 0;
			}
			GetProgress() { return this.Result.Hits / max(1, this.D.Reloads); }
			OnBegin() {
				// A faster bar gets a shorter clock, so the choice stays the same at every difficulty.
				this.TimeLimit = f(this.TimeLimit / this.Speed);
				this.SafeFrom = f(1 - min(f(.32), f(f(1 - f(this.D.SafeStart)) * this.Size)));
				this.Next();
			}
			Next() {
				const D = this.D;
				const Center = D.bRandomRisky ? f(this.Random.FRandRange(f(.28), f(.56))) : f(D.RiskyCenter), Half = min(f(.12), f(f(f(D.RiskySize) * this.Size) * .5));
				this.RiskyFrom = f(Center - Half);
				this.RiskyTo = min(f(Center + Half), this.SafeFrom);
				this.Fill = 0;
				this.bLoaded = false;
			}
			Jammed() {
				if (!this.Miss()) return;
				this.Jam = 1;
			}
			OnStep(Dt) {
				const D = this.D;
				if (this.Jam > 0) { if ((this.Jam = f(this.Jam - f(f(Dt * this.Speed) / max(f(.01), f(D.JamSeconds))))) <= 0) { this.Jam = 0; this.Next(); } return; }
				if (this.bLoaded) { if ((this.Rest = f(this.Rest - f(Dt * this.Speed))) <= 0) this.Next(); return; }
				this.Fill = f(this.Fill + f(f(Dt * this.Speed) / f(D.FillSeconds)));
				if (this.Fill >= 1) { this.Fill = 1; this.Jammed(); }
			}
			OnButton(Button, bPressed) {
				// A double tap just after a reload is not a mistake.
				if (Button !== Btn.Primary || !bPressed || this.Jam > 0 || this.bLoaded || this.Fill < f(.05)) return;
				const bRisky = this.Fill >= this.RiskyFrom && this.Fill <= this.RiskyTo, bSafe = this.Fill >= this.SafeFrom;
				if (!bRisky && !bSafe) { this.Jammed(); return; }
				this.Hit(bRisky ? 'Perfect' : 'Safe', bRisky ? 1 : this.D.SafeScore, bRisky ? 1 : .5);
				if (this.Result.Hits >= this.D.Reloads) { this.Finish(true); return; }
				this.bLoaded = true;
				this.Rest = f(.35);
			}
			OnAutoPlay(Dt) {
				if (this.Jam <= 0 && !this.bLoaded && this.Fill >= f(f(this.RiskyFrom + this.RiskyTo) * .5)) this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ two gauges

	SC.define('SkillCheckGauges', {
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Value = V(.5); this.Zone = V(.5); this.ZoneSize = f(.3); this.Progress = 0;
				this.Shove = V(0); this.Goal = V(.5); this.ShoveLeft = 0; this.RoamLeft = 0; this.BothSeconds = 0;
			}
			IsInZone(Gauge) { const k = Gauge ? 'Y' : 'X'; return abs(this.Value[k] - this.Zone[k]) <= this.ZoneSize * .5; }
			GetProgress() { return this.Progress; }
			OnBegin() {
				this.Value = V(.5); this.Zone = V(.5); this.Goal = V(.5);
				this.ZoneSize = min(f(.9), f(f(this.D.ZoneSize) * this.Size));
			}
			OnStep(Dt) {
				const D = this.D, Random = this.Random, Speed = this.Speed;
				if ((this.ShoveLeft = f(this.ShoveLeft - Dt)) <= 0) {
					this.ShoveLeft = f(f(D.DriftSeconds) * Random.FRandRange(f(.6), f(1.4)));
					this.Shove = mul(RandV(Random, -1, 1), f(D.Drift));
				}
				if (D.ZoneRoam > 0) {
					if ((this.RoamLeft = f(this.RoamLeft - Dt)) <= 0) {
						this.RoamLeft = f(Random.FRandRange(1, f(2.2)) / f(max(f(.01), f(D.ZoneSpeed)) * Speed));
						this.Goal = add(V(.5), mul(RandV(Random, -1, 1), f(D.ZoneRoam)));
					}
					this.Zone = add(this.Zone, mul(sub(this.Goal, this.Zone), min(1, f(f(f(1.5 * f(D.ZoneSpeed)) * Speed) * Dt))));
				}
				const Steer = sub(this.Axis, mul(swapped(this.Axis), f(D.Link)));
				this.Value = add(this.Value, mul(add(mul(Steer, f(D.MoveSpeed)), mul(add(this.Shove, V(f(D.Rise))), Speed)), Dt));

				const bBoth = this.IsInZone(0) && this.IsInZone(1);
				if (bBoth) this.BothSeconds = f(this.BothSeconds + Dt);
				this.Progress = clamp(f(this.Progress + f(Dt * (bBoth ? f(D.GainPerSecond) : -f(D.LossPerSecond)))), 0, 1);
				if (min(this.Value.X, this.Value.Y) <= 0 || max(this.Value.X, this.Value.Y) >= 1) { if (this.Miss()) this.Value = this.Zone; return; }
				if (this.Progress < 1) return;
				this.Result.Hits = 1;
				this.ScoreSum = f(f(this.BothSeconds / max(f(.01), this.Elapsed)) * (1 + this.Result.Misses));
				this.Finish(true);
			}
			OnAutoPlay(Dt) {
				const D = this.D, Link = f(D.Link);
				// What each gauge should do, then the steering that gives it, link included.
				const Want = sub(mul(sub(this.Zone, this.Value), 9), V(f(f(f(D.Rise) * this.Speed) / f(D.MoveSpeed))));
				const Steer = mul(add(Want, mul(swapped(Want), Link)), 1 / max(f(.1), f(1 - f(Link * Link))));
				const Round = v => floor(clamp(v, -1, 1) * 20 + .5) / 20;
				this.SetAxis(V(Round(Steer.X), Round(Steer.Y)));
			}
		},
	});

	// ------------------------------------------------------------------ pour

	SC.define('SkillCheckPour', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Level = 0; this.Line = f(.7); this.Flow = 0; this.bJudged = false;
				this.Rest = 0; this.Pours = 0; this.bGood = true; this.bPouring = false; this.bStarted = false;
			}
			GetProgress() { return this.Result.Hits / max(1, this.D.Glasses); }
			OnBegin() { this.NewGlass(); }
			NewGlass() {
				const Low = f(this.D.LineLowest), High = f(this.D.LineHighest);
				// The same glass comes back after a mistake.
				if (this.bGood) this.Line = f(this.Random.FRandRange(min(Low, High), max(Low, High)));
				this.Level = this.Flow = this.Rest = 0;
				this.Pours = 0;
				this.bJudged = this.bPouring = this.bStarted = this.bGood = false;
			}
			/** The C++ changes level and flow in place; here S is { Level, Flow }, which may be this. */
			Runs(S, bOpen, Dt) {
				const D = this.D;
				S.Flow = clamp(f(S.Flow + f((bOpen ? Dt : -Dt) / max(f(.02), f(D.StreamSeconds)))), 0, 1);
				S.Level = f(S.Level + f(f(f(f(S.Flow * this.Speed) / f(D.FillSeconds)) * f(1 + f(f(f(D.Taper) * 2.5) * S.Level))) * Dt));
			}
			OnStep(Dt) {
				const D = this.D;
				if (this.bJudged) {
					this.Flow = max(0, f(this.Flow - f(Dt / max(f(.02), f(D.StreamSeconds)))));
					if ((this.Rest = f(this.Rest - Dt)) <= 0) this.NewGlass();
					return;
				}
				const Before = this.Level;
				this.Runs(this, this.bPouring, Dt);
				// It can be heard filling, which helps when it cannot be seen.
				if (floor(f(this.Level * 10)) > floor(f(Before * 10))) this.Emit('Tick', '', this.Level * .7);
				let bBad = false;
				if (this.Level >= 1) { this.Level = 1; bBad = true; }
				else if (this.bStarted && !this.bPouring && this.Flow <= 0) {
					this.bStarted = false;
					const Band = SC.Band.Find(D.Bands, abs(f(this.Level - this.Line)), this.Size);
					if (Band !== -1) {
						this.HitBand(D.Bands[Band]);
						if (this.Result.Hits >= D.Glasses) { this.Finish(true); return; }
						this.bJudged = this.bGood = true;
						this.Rest = f(.6);
						return;
					}
					bBad = ++this.Pours >= D.PoursPerGlass || this.Level > this.Line;
				}
				if (!bBad) return;
				this.bJudged = true;
				this.bPouring = false;
				this.Rest = f(.8);
				this.Miss();
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || this.bJudged) return;
				this.bPouring = bPressed;
				this.bStarted = this.bStarted || bPressed;
			}
			OnAutoPlay(Dt) {
				if (this.bJudged) { this.Release(Btn.Primary); return; }
				// Where it would end if the stream were cut now.
				const S = { Level: this.Level, Flow: this.Flow };
				for (let i = 0; i < 2400 && S.Flow > 0; ++i) this.Runs(S, false, SC.STEP);
				if (S.Level < this.Line) { if (!this.bStarted || this.bPouring) this.Press(Btn.Primary); }
				else this.Release(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ soft landing

	SC.define('SkillCheckLanding', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Position = V(.5, .95); this.Velocity = V(0); this.Pad = .5; this.PadSize = f(.2); this.Fuel = 1; this.bThrusting = false; this.WindNow = 0;
				this.StartX = .5; this.PadHome = .5; this.WindSide = 1;
			}
			/** True when touching down at this speed would count. */
			IsSlowEnough() { return this.Judge() !== -1; }
			GetProgress() { return this.Phase === 'Finished' && this.Result.Outcome === 'Passed' ? 1 : clamp(f(1 - f(this.Position.Y)), 0, f(.99)); }
			Judge() { return SC.Band.Find(this.D.Bands, max(0, -f(this.Velocity.Y)), f(this.Size * 2)); }
			OnBegin() {
				const D = this.D, Random = this.Random;
				this.PadSize = min(f(.8), f(f(D.PadSize) * this.Size));
				const Edge = f(f(f(this.PadSize * .5) + f(.02)) + (D.PadSpeed > 0 ? f(.2) : 0));
				this.PadHome = Edge < .5 ? f(Random.FRandRange(Edge, f(1 - Edge))) : .5;
				// Never straight above the pad.
				this.StartX = f(this.PadHome + Random.FRandRange(.25, f(.42)) * (this.PadHome > .5 ? -1 : 1));
				this.WindSide = Random.FRand() < .5 ? -1 : 1;
				this.Launch();
			}
			Launch() {
				this.Position = V(clamp(this.StartX, f(.05), f(.95)), .95);
				this.Velocity = V(0);
				this.Pad = this.PadHome;
				this.Fuel = 1;
				this.bThrusting = false;
			}
			OnStep(Dt) {
				const D = this.D, Speed = this.Speed, Elapsed = this.Elapsed;
				if (D.PadSpeed > 0) this.Pad = f(this.PadHome + f(f(.2) * f(Math.sin(f(f(f(Elapsed * f(D.PadSpeed)) * Speed) / f(.2))))));
				this.WindNow = f(f(f(f(D.Wind) * Speed) * this.WindSide) * f(f(.7) + f(f(.3) * f(Math.sin(f(Elapsed * f(1.3)))))));
				this.bThrusting = (this.IsHeld(Btn.Primary) || this.IsHeld(Btn.Up)) && this.Fuel > 0;
				if (this.bThrusting && D.FuelSeconds > 0) this.Fuel = max(0, f(this.Fuel - f(Dt / f(D.FuelSeconds))));
				const P = V(this.Position.X, this.Position.Y), Vel = V(this.Velocity.X, this.Velocity.Y);
				this.Position = P; this.Velocity = Vel;
				Vel.Y += f(f((this.bThrusting ? f(D.Thrust) : 0) - f(f(D.Gravity) * Speed)) * Dt);
				Vel.X += (this.Axis.X * f(D.SideThrust) + this.WindNow) * Dt;
				Vel.X *= max(0, f(1 - f(f(1.4) * Dt)));
				P.X += Vel.X * Dt; P.Y += Vel.Y * Dt;
				if (P.Y > 1) { P.Y = 1; Vel.Y = min(0, Vel.Y); }
				if (P.X < 0 || P.X > 1) { P.X = clamp(P.X, 0, 1); Vel.X = 0; }
				if (P.Y > 0) return;
				P.Y = 0;
				const Band = abs(P.X - this.Pad) <= this.PadSize * .5 ? this.Judge() : -1;
				if (Band !== -1) { this.HitBand(D.Bands[Band]); this.Finish(true); }
				else if (this.Miss()) this.Launch();
			}
			OnAutoPlay(Dt) {
				const D = this.D, Speed = this.Speed, PadSpeed = f(D.PadSpeed), Thrust = f(D.Thrust), P = this.Position, Vel = this.Velocity;
				const PadMove = PadSpeed > 0 ? f(f(PadSpeed * Speed) * f(Math.cos(f(f(f(this.Elapsed * PadSpeed) * Speed) / f(.2))))) : 0;
				const Off = f(this.Pad - P.X);
				const Push = f(f(Off * 9) + (PadMove - Vel.X) * 4 - f(this.WindNow / max(f(.1), f(D.SideThrust))));
				this.SetAxis(V(f(floor(f(f(clamp(Push, -1, 1) * 20) + .5)) / 20), 0));
				const Touch = f(f(Largest(D.Bands) * this.Size) * f(.4));
				// As fast as it can still brake from, with some to spare.
				const Brake = max(f(.02), f(Thrust - f(f(D.Gravity) * Speed)));
				let Want = -f(f(Touch * f(.8)) + min(f(.6), f(Math.sqrt(f(f(f(1.1) * Brake) * f(P.Y))))));
				if (abs(Off) > f(this.PadSize * f(.35)) && P.Y < .22) Want = 0;
				if (Vel.Y < Want) this.Press(Btn.Primary); else this.Release(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ stay on target

	SC.define('SkillCheckChase', {
		usesPointer: () => true,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Cursor = V(.5); this.Target = V(.5); this.Progress = 0; this.bOnTarget = false; this.bHidden = false;
				this.Velocity = V(0); this.Heading = V(1, 0); this.TurnLeft = 0; this.DashLeft = 0; this.OnSeconds = 0;
				/** The target may drift over a player who has not moved; that must not win. */
				this.bTouched = false;
			}
			GetRadius() { return f(f(f(this.D.TargetSize) * this.Size) * .5); }
			GetProgress() { return this.Progress; }
			OnPointer(Value) { this.Cursor = Value; this.bTouched = true; }
			OnSteer() { this.bTouched = true; }
			OnBegin() {
				this.Target = RandV(this.Random, f(.2), f(.8));
				this.DashLeft = f(this.D.DashEvery);
			}
			OnStep(Dt) {
				const D = this.D, Random = this.Random, Speed = this.Speed, Axis = this.Axis;
				if (!(abs(Axis.X) <= 1e-4 && abs(Axis.Y) <= 1e-4)) this.Cursor = V(clamp(this.Cursor.X + Axis.X * f(D.StickSpeed) * Dt, 0, 1), clamp(this.Cursor.Y - Axis.Y * f(D.StickSpeed) * Dt, 0, 1));

				if ((this.TurnLeft = f(this.TurnLeft - Dt)) <= 0) {
					this.TurnLeft = f(f(D.TurnSeconds) * Random.FRandRange(f(.6), f(1.4)) / Speed);
					// Aims for a point inside, so it never hugs the edge.
					this.Heading = norm(sub(RandV(Random, f(.1), f(.9)), this.Target));
				}
				let Pace = f(f(D.TargetSpeed) * Speed);
				if (D.DashEvery > 0) {
					const Before = this.DashLeft;
					this.DashLeft = f(this.DashLeft - Dt);
					if (Before > f(.3) && this.DashLeft <= f(.3)) this.Emit('Warning', '', .4);
					if (this.DashLeft <= 0) Pace = f(Pace * 3.5);
					if (this.DashLeft <= f(-.2)) this.DashLeft = f(f(D.DashEvery) * Random.FRandRange(f(.6), f(1.4)) / Speed);
				}
				const Velocity = add(this.Velocity, mul(sub(mul(this.Heading, Pace), this.Velocity), min(1, f(9 * Dt))));
				const Target = add(this.Target, mul(Velocity, Dt)), Heading = V(this.Heading.X, this.Heading.Y);
				const Margin = min(f(.45), this.GetRadius());
				for (let i = 0; i < 2; ++i) {
					const k = i ? 'Y' : 'X';
					if (Target[k] < Margin || Target[k] > f(1 - Margin)) { Target[k] = clamp(Target[k], Margin, 1 - Margin); Heading[k] = abs(Heading[k]) * (Target[k] < .5 ? 1 : -1); Velocity[k] = 0; }
				}
				this.Velocity = Velocity; this.Target = Target; this.Heading = Heading;
				if (D.HideEvery > 0) this.bHidden = f(this.Elapsed % f(f(D.HideEvery) + f(D.HideSeconds))) > f(D.HideEvery);

				const bWas = this.bOnTarget;
				this.bOnTarget = this.bTouched && dist(this.Cursor, this.Target) <= this.GetRadius();
				if (this.bOnTarget && !bWas) this.Emit('Tick', '', .4);
				if (this.bOnTarget) this.OnSeconds = f(this.OnSeconds + Dt);
				this.Progress = clamp(f(this.Progress + f(Dt * (this.bOnTarget ? f(D.GainPerSecond) : -f(D.LossPerSecond)))), 0, 1);
				if (this.Progress < 1) return;
				this.Result.Hits = 1;
				this.ScoreSum = f(this.OnSeconds / max(f(.01), this.Elapsed));
				this.Finish(true);
			}
			OnAutoPlay(Dt) {
				const To = sub(this.Target, this.Cursor);
				this.SetPointer(add(this.Cursor, mul(norm(To), min(len(To), 1.6 * Dt))));
			}
		},
	});

	// ------------------------------------------------------------------ pump

	SC.define('SkillCheckPump', {
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Level = 0; this.Limit = 1; this.ZoneSize = f(.2); this.Hold = 0; this.PlayClock = 0; }
			IsInZone() { return this.Level >= f(this.Limit - this.ZoneSize); }
			GetProgress() { return f(f(this.Result.Hits + f(this.Hold * f(.99))) / max(1, this.D.Balloons)); }
			OnBegin() {
				this.ZoneSize = min(f(.6), f(f(this.D.ZoneSize) * this.Size));
				this.NewBalloon();
			}
			NewBalloon() {
				this.Limit = f(1 - this.Random.FRandRange(0, f(this.D.LimitVariation)));
				this.Level = this.Hold = 0;
			}
			OnStep(Dt) {
				const D = this.D;
				this.Level = max(0, f(this.Level - f(f(f(D.LeakPerSecond) * this.Speed) * Dt)));
				this.Hold = this.IsInZone() ? f(this.Hold + f(f(Dt * this.Speed) / max(f(.01), f(D.HoldSeconds)))) : 0;
				if (this.Hold < 1) return;
				const Close = f(1 - f(f(this.Limit - this.Level) / max(f(.01), this.ZoneSize)));
				this.Hit(Close > f(.6) ? 'Perfect' : 'Good', f(f(.55) + f(f(.45) * min(1, f(Close / f(.6))))), Close);
				if (this.Result.Hits >= D.Balloons) this.Finish(true); else this.NewBalloon();
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || !bPressed) return;
				const D = this.D, Variation = f(D.PumpVariation);
				const bWas = this.IsInZone();
				this.Level = f(this.Level + f(D.PumpSize) * this.Random.FRandRange(f(1 - Variation), f(1 + Variation)));
				this.Emit('Tick', '', min(1, this.Level / this.Limit));
				if (this.Level > this.Limit) { if (this.Miss()) this.NewBalloon(); return; }
				if (this.IsInZone() && !bWas) this.Emit('Warning', '', .3);
			}
			OnAutoPlay(Dt) {
				const D = this.D;
				// Short of the zone it takes a small gamble; inside it, none.
				const Most = f(f(D.PumpSize) * f(1 + f(f(D.PumpVariation) * (this.IsInZone() ? 1 : .25))));
				if ((this.PlayClock = f(this.PlayClock + Dt)) < f(.16) || f(this.Level + Most) > this.Limit) return;
				this.PlayClock = 0;
				this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ sprint and rest

	SC.define('SkillCheckSprint', {
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Progress = 0; this.Stamina = 1; this.Collapse = 0; this.Chaser = f(-.2); this.SinceStep = 10;
				this.AssistClock = 0; this.PlayClock = 0; this.bResting = false;
			}
			GetProgress() { return this.Progress; }
			Stride() {
				const D = this.D;
				this.SinceStep = 0;
				this.Progress = min(1, f(this.Progress + f(D.StepSize)));
				// Harder settings tire you faster.
				this.Stamina = max(0, f(this.Stamina - f(f(D.StaminaPerStep) * this.Speed)));
				this.Emit('Tick', '', this.Stamina);
				if (this.Progress >= 1) { this.FinishByTime(); return; }
				if (this.Stamina <= 0 && this.Miss()) this.Collapse = 1;
			}
			OnStep(Dt) {
				const D = this.D;
				this.SinceStep = f(this.SinceStep + Dt);
				this.Progress = max(0, f(this.Progress - f(f(f(D.SlideBack) * this.Speed) * Dt)));
				if (D.ChaserSpeed > 0 && (this.Chaser = f(this.Chaser + f(f(f(D.ChaserSpeed) * this.Speed) * Dt))) >= this.Progress && this.Elapsed > 1) { this.Finish(false); return; }
				if (this.Collapse > 0) { this.Collapse = max(0, f(this.Collapse - f(Dt / max(f(.01), f(D.CollapseSeconds))))); this.SinceStep = 0; }
				else if (this.SinceStep > f(D.RestDelay)) {
					const Before = this.Stamina;
					this.Stamina = min(1, f(this.Stamina + f(f(D.RecoverPerSecond) * Dt)));
					if (Before < 1 && this.Stamina >= 1) this.Emit('Warning', '', .2);
				}
				if (!this.Params.Accessibility.bHoldInsteadOfMash) return;
				this.AssistClock = this.IsHeld(Btn.Primary) && this.Collapse <= 0 ? f(this.AssistClock + Dt) : 0;
				if (this.AssistClock > f(.13)) { this.AssistClock = 0; this.Stride(); }
			}
			OnButton(Button, bPressed) { if (Button === Btn.Primary && bPressed && this.Collapse <= 0) this.Stride(); }
			OnAutoPlay(Dt) {
				if (this.Stamina < f(f(f(this.D.StaminaPerStep) * this.Speed) * f(1.8))) this.bResting = true;
				else if (this.Stamina > f(.92)) this.bResting = false;
				if (this.bResting || (this.PlayClock = f(this.PlayClock + Dt)) < f(.15)) return;
				this.PlayClock = 0;
				this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ go or stop

	SC.define('SkillCheckGoStop', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Index = 0; this.bShowing = false; this.bStop = false; this.bWrongColor = false; this.TimeLeft = 0;
				/** 'Go', 'Stop' or 'Changes'. */
				this.Signs = [];
				this.Clock = 0; this.Gap = 0; this.Length = 1; this.SinceChange = 0;
			}
			GetProgress() { return this.Index / max(1, this.Signs.length); }
			ShouldPress() { return this.bStop === this.D.bReversed; }
			OnBegin() {
				const D = this.D, Random = this.Random;
				const Count = max(2, D.SignCount), Stops = clamp(floor(f(f(Count * f(D.StopChance)) + .5)), 1, Count - 1);
				for (let i = 0; i < Count; ++i) this.Signs.push(i >= Stops ? 'Go' : Random.FRand() < f(D.ChangeChance) ? 'Changes' : 'Stop');
				for (let i = Count - 1; i > 0; --i) Swap(this.Signs, i, Random.RandRange(0, i));
				this.Gap = f(.3);
			}
			Next() {
				this.bShowing = false;
				this.TimeLeft = 0;
				this.Gap = f(f(this.D.GapSeconds) * this.Random.FRandRange(f(.6), f(1.6)) / this.Speed);
				if (++this.Index >= this.Signs.length) this.Finish(true);
			}
			OnStep(Dt) {
				const D = this.D;
				if (!this.bShowing) {
					if ((this.Gap = f(this.Gap - Dt)) > 0) return;
					const Show = f(f(D.ShowSeconds) / this.Speed);
					this.bShowing = true;
					this.bStop = this.Signs[this.Index] !== 'Go';
					this.bWrongColor = D.bWrongColors && this.Random.FRand() < .5;
					this.Clock = this.SinceChange = 0;
					// One that changes stays up longer, so there is as much time after the change as for any other.
					this.Length = this.Signs[this.Index] === 'Changes' ? f(Show * f(1.6)) : Show;
					this.TimeLeft = 1;
					this.Emit('Tick', '', .35);
					return;
				}
				this.Clock = f(this.Clock + Dt);
				this.SinceChange = f(this.SinceChange + Dt);
				this.TimeLeft = max(0, f(1 - f(this.Clock / this.Length)));
				if (this.bStop && this.Signs[this.Index] === 'Changes' && this.Clock >= f(this.Length * f(f(.6) / f(1.6)))) { this.bStop = false; this.SinceChange = 0; this.Emit('Tick', '', .6); }
				if (this.Clock < this.Length) return;
				if (this.ShouldPress()) { if (!this.Miss()) return; }
				else this.Hit('', 1, .35);
				this.Next();
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || !bPressed) return;
				if (!this.bShowing) { this.Miss(); return; }
				if (this.ShouldPress()) {
					const Band = SC.Band.Find(this.D.Bands, this.SinceChange, f(this.Size * 2));
					if (Band === -1) this.Hit('Slow', .3, .3); else this.HitBand(this.D.Bands[Band]);
				}
				else if (!this.Miss()) return;
				this.Next();
			}
			OnAutoPlay(Dt) { if (this.bShowing && this.ShouldPress() && this.SinceChange > f(.14)) this.Tap(Btn.Primary); }
		},
	});

	// ------------------------------------------------------------------ type the phrase

	const Alnum = /^[\p{L}\p{N}]$/u;
	/** Takes a character code. */
	const Counts = C => C === 32 || Alnum.test(String.fromCharCode(C));

	SC.define('SkillCheckTyping', {
		usesTyping: () => true,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Phrase = ''; this.Typed = 0; this.Round = 0; this.bHidden = false;
				this.Lines = []; this.Shown = 0; this.PlayClock = 0;
			}
			IsTyped(Character) { return this.D.bBackwards ? Character >= this.Phrase.length - this.Typed : Character < this.Typed; }
			/** The place to type next, or -1. */
			GetNext() { return this.Typed >= this.Phrase.length ? -1 : this.D.bBackwards ? this.Phrase.length - 1 - this.Typed : this.Typed; }
			GetProgress() { return f(f(this.Round + f(this.Typed / max(1, this.Phrase.length))) / max(1, this.Lines.length)); }
			OnBegin() {
				const D = this.D;
				let Pool = [], Characters = 0;
				for (let i = 0; i < max(1, D.PhraseCount); ++i) {
					if (!Pool.length) Pool = D.Phrases.slice();
					// Nothing to choose from still has to give something to type.
					let Line = 'SKILL';
					if (Pool.length) { const Pick = this.Random.RandRange(0, Pool.length - 1); Line = Pool[Pick].toUpperCase().trim(); Pool.splice(Pick, 1); }
					let Real = 0;
					for (let c = 0; c < Line.length; ++c) if (Counts(Line.charCodeAt(c))) ++Real;
					if (!Real) { Line = 'SKILL'; Real = 5; }
					Characters += Real;
					this.Lines.push(Line);
				}
				if (D.SecondsPerCharacter > 0 && !this.Params.Accessibility.bNoTimeLimits) this.TimeLimit = f(f(f(f(Characters * f(D.SecondsPerCharacter)) / this.Speed) + f(f(D.ShowSeconds) * this.Lines.length)) * f(this.Params.Modifiers.TimeScale));
				this.StartLine();
			}
			StartLine() {
				this.Phrase = this.Lines[this.Round];
				this.Typed = 0;
				this.Shown = 0;
				this.bHidden = false;
				this.SkipSigns();
			}
			SkipSigns() { while (this.GetNext() !== -1 && !Counts(this.Phrase.charCodeAt(this.GetNext()))) ++this.Typed; }
			OnStep(Dt) {
				this.Shown = f(this.Shown + Dt);
				if (this.D.ShowSeconds > 0 && this.Shown >= f(this.D.ShowSeconds)) this.bHidden = true;
			}
			OnCharacter(Character) {
				const Next = this.GetNext();
				if (Next === -1 || !Counts(Character)) return;
				if (this.D.ShowSeconds > 0) this.bHidden = true;
				if (String.fromCharCode(Character).toUpperCase() !== this.Phrase[Next]) {
					if (this.Miss() && this.D.bRestartOnMistake) { this.Typed = 0; this.SkipSigns(); }
					return;
				}
				++this.Typed;
				this.SkipSigns();
				this.Hit('', 1, .25 + .5 * this.Typed / this.Phrase.length);
				if (this.Typed < this.Phrase.length) return;
				// Keep the finished phrase on show at the end.
				if (++this.Round < this.Lines.length) this.StartLine();
				else { this.Round = this.Lines.length - 1; this.bHidden = false; this.Finish(true); }
			}
			OnAutoPlay(Dt) {
				if ((this.PlayClock = f(this.PlayClock + Dt)) < f(.13) || this.GetNext() === -1) return;
				this.PlayClock = 0;
				this.TypeCharacter(this.Phrase[this.GetNext()]);
			}
		},
	});

	// ------------------------------------------------------------------ echo the rhythm

	SC.define('SkillCheckEcho', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Times = []; this.Entered = 0; this.Round = 0; this.bListening = true; this.Clock = 0; this.Waited = 0; }
			GetProgress() { return f(f(this.Round + f(this.Entered / max(1, this.Times.length))) / max(1, this.D.Rounds)); }
			OnBegin() { this.StartRound(); }
			StartRound() {
				const D = this.D, Random = this.Random;
				const HalfBeat = f(30 / f(f(D.BeatsPerMinute) * this.Speed));
				const Times = this.Times = [0];
				const Count = max(2, D.Taps + this.Round * D.GrowPerRound);
				while (Times.length < Count) Times.push(f(Times[Times.length - 1] + f(HalfBeat * (Random.FRand() < f(D.OffbeatChance) ? 1 : Random.FRand() < .25 ? 4 : 2))));
				this.Listen();
			}
			Listen() {
				this.bListening = true;
				this.Entered = 0;
				this.Waited = 0;
				this.Clock = -.5;
			}
			Slip() { if (this.Miss()) this.Listen(); }
			OnStep(Dt) {
				const Times = this.Times;
				if (this.bListening) {
					const Before = this.Clock;
					this.Clock = f(this.Clock + Dt);
					for (const T of Times) if (Before < T && this.Clock >= T) this.Emit('Tick', '', .85);
					if (this.Clock > f(Times[Times.length - 1] + f(.45))) { this.bListening = false; this.Clock = 0; }
					return;
				}
				if (this.Entered === 0) { if ((this.Waited = f(this.Waited + Dt)) > 4) this.Slip(); return; }
				this.Clock = f(this.Clock + Dt);
				if (this.Clock > f(Times[this.Entered] + f(f(Largest(this.D.Bands) * this.Size) * .5))) this.Slip();
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || !bPressed || this.bListening) return;
				if (this.Entered === 0) { this.Clock = 0; this.Hit('', 1, .7); }
				else {
					const Band = SC.Band.Find(this.D.Bands, abs(f(this.Clock - this.Times[this.Entered])), this.Size);
					if (Band === -1) { this.Slip(); return; }
					this.HitBand(this.D.Bands[Band]);
				}
				if (++this.Entered < this.Times.length) return;
				if (++this.Round < this.D.Rounds) this.StartRound();
				else { this.Entered = 0; this.Finish(true); }
			}
			OnAutoPlay(Dt) {
				if (!this.bListening && (this.Entered === 0 ? this.Waited > f(.4) : this.Clock >= f(this.Times[this.Entered] - Dt))) this.Tap(Btn.Primary);
			}
		},
	});
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
