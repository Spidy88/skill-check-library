// The eight core kinds of check, ported from SkillCheckTiming, Notes, Reaction, Control, Effort, Sequence, Search and Aim .cpp.
// Every f() stands for one rounding to 32 bits that the C++ does too, so do not merge or drop any.
// Where the C++ draws two random numbers inside one FVector2D(...), the compiled game draws Y first, so Y comes first here.
(function (SC) {
	'use strict';
	const { f, clamp, frac, V, add, sub, mul, dist, len, norm, lerpv, Btn, Band } = SC;
	const { abs, min, max, floor } = Math;
	const TWO_PI = f(6.28318530717), DOUBLE_TWO_PI = 6.28318530717958647692;
	const DefaultBands = SC.getBands({});
	/** FMath::FInterpTo, all in floats. */
	const interpToF = (now, goal, dt, speed) => {
		if (speed <= 0) return goal;
		const d = f(goal - now);
		if (f(d * d) < f(1e-8)) return goal;
		return f(now + f(d * clamp(f(dt * speed), 0, 1)));
	};
	const lerpF = (a, b, t) => f(a + f(t * f(b - a)));
	const smoothStepF = (a, b, x) => {
		if (x < a) return 0;
		if (x >= b) return 1;
		const t = f(f(x - a) / f(b - a));
		return f(f(t * t) * f(3 - f(2 * t)));
	};
	const largest = Bands => f(Band.Largest(Bands));

	// ------------------------------------------------------------------ Timing

	/** Distance covered after this fraction of a trip. */
	function Eased(D, F) {
		F = clamp(F, 0, 1);
		switch (D.Ease) {
		case 'EaseIn': return f(F * F);
		case 'EaseOut': { const q = f(1 - F); return f(1 - f(q * q)); }
		case 'EaseInOut': return f(f(F * F) * f(3 - f(2 * F)));
		case 'Exponential': return f(f(f(Math.exp(f(4 * F))) - 1) / f(f(Math.exp(4)) - 1));
		case 'CustomCurve': return F;  // curve assets stay in Unreal; without one the C++ does the same
		default: return F;
		}
	}

	SC.define('SkillCheckTiming', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Marker = 0; this.MarkerAlpha = 1; this.bMoving = false; this.TargetScale = 1; this.Targets = []; this.HitsNeeded = 1;
				this.Trip = 0; this.Rate = 1; this.Wobble = 0; this.WobbleGoal = 0; this.WobbleLeft = 0; this.LastDistance = 1;
				this.Direction = 1; this.Trips = 0;
			}
			Eased(F) { return Eased(this.D, F); }
			GetProgress() { return f(this.Result.Hits / max(1, this.HitsNeeded)); }
			OnBegin() {
				const D = this.D;
				let Real = 0;
				for (const T of D.Targets) Real += T.bDecoy ? 0 : 1;
				this.HitsNeeded = max(1, D.HitsRequired) * (D.bHitEveryTarget ? max(1, Real) : 1);
				this.TargetScale = this.Size;
				this.Rate = this.Speed;
				this.ResetMarker();
				this.PlaceTargets();
			}
			ResetMarker() {
				this.Trip = 0;
				this.Trips = 0;
				this.Direction = 1;
				this.LastDistance = 1;
				this.bMoving = this.D.Trigger === 'Press';
				this.UpdateMarker();
			}
			UpdateMarker() {
				const D = this.D, At = Eased(D, this.Trip), FadeStart = f(D.FadeStart);
				this.Marker = lerpF(f(D.TrackStart), f(D.TrackEnd), this.Direction > 0 ? At : f(1 - At));
				this.MarkerAlpha = FadeStart >= 1 ? 1 : f(1 - smoothStepF(FadeStart, max(f(D.FadeEnd), f(FadeStart + f(.01))), this.Trip));
			}
			PlaceTargets() {
				const D = this.D;
				const Low = f(min(D.TrackStart, D.TrackEnd)), High = f(max(D.TrackStart, D.TrackEnd)), Outer = f(largest(D.Bands) * this.TargetScale);
				const Targets = this.Targets = [];
				for (const T of D.Targets) Targets.push({ Center: .5, SizeScale: f(T.SizeScale), bDecoy: T.bDecoy, bDone: false, Home: f(T.Center), bResting: false });
				if (D.bRandomTargets) {
					// Try whole layouts. Targets must be apart, and should leave the player time to react; keep the best one found.
					let Best = [], BestRoom = -3.402823466e+38;
					for (let Try = 0; Try < 200 && BestRoom < 0; ++Try) {
						let Room = 0;
						for (let i = 0; i < Targets.length; ++i) {
							const T = Targets[i], Half = f(f(Outer * T.SizeScale) * .5), From = f(Low + Half), To = f(High - Half);
							T.Home = From >= To ? f(f(Low + High) * .5) : f(this.Random.FRandRange(From, To));
							Room = min(Room, f(f(f(abs(f(T.Home - this.Marker)) - min(f(.22), f(f(High - Low) * .25))) - Half) * (T.bDecoy ? f(.02) : f(.1))));
							for (let k = 0; k < i; ++k) Room = min(Room, f(f(f(abs(f(T.Home - Targets[k].Home)) - Half) - f(f(Outer * Targets[k].SizeScale) * .5)) - f(.02)));
						}
						if (Room <= BestRoom) continue;
						BestRoom = Room;
						Best = Targets.map(T => T.Home);
					}
					for (let i = 0; i < Targets.length; ++i) Targets[i].Home = Best[i];
				}
				for (const T of Targets) T.Center = T.Home;
			}
			Reach() {
				const D = this.D;
				return D.HitRule === 'Center' ? 0 : f((D.HitRule === 'AnyOverlap' ? .5 : -.5) * f(D.MarkerSize));
			}
			DistanceTo(Target) {
				const D = this.D, Distance = abs(f(this.Marker - Target.Center));
				// On a full loop the two ends of the track are the same place.
				return D.AtTheEnd === 'Wrap' && D.TrackStart <= 0 && D.TrackEnd >= 1 ? min(Distance, f(1 - Distance)) : Distance;
			}
			/** The next target to hit when they go in order, otherwise -1. */
			GetNextTarget() {
				if (!this.D.bTargetsInOrder) return -1;
				return this.Targets.findIndex(T => !T.bDecoy && !T.bDone);
			}
			OnStep(Dt) {
				const D = this.D, Targets = this.Targets;
				for (let i = 0; i < Targets.length; ++i) {
					const T = D.Targets[i];
					if (T.MoveRange > 0 && T.MoveSpeed > 0) {
						const P = f(frac(f(f(f(this.Elapsed * f(T.MoveSpeed)) * this.Speed) + .25)));
						Targets[i].Center = clamp(f(Targets[i].Home + f(f(T.MoveRange) * (P < .5 ? f(f(4 * P) - 1) : f(3 - f(4 * P))))), 0, 1);
					}
				}
				if (this.bMoving) {
					if (D.SpeedVariation > 0) {
						if ((this.WobbleLeft = f(this.WobbleLeft - Dt)) <= 0) { this.WobbleLeft = f(this.Random.FRandRange(f(.15), .5)); this.WobbleGoal = f(this.Random.FRandRange(-1, 1)); }
						this.Wobble = interpToF(this.Wobble, this.WobbleGoal, Dt, 6);
					}
					this.Trip = f(this.Trip + f(f(f(f(D.MarkerSpeed) * this.Rate) * f(1 + f(this.Wobble * f(D.SpeedVariation)))) * Dt));
					if (this.Trip >= 1) {
						this.Trip = f(this.Trip - 1);
						if (D.AtTheEnd === 'Bounce') this.Direction = -this.Direction;
						if (D.MaxTrips > 0 && ++this.Trips >= D.MaxTrips) {
							if (this.Miss()) this.Restart();
							return;
						}
					}
					this.UpdateMarker();
				}
				const Outer = f(largest(D.Bands) * this.TargetScale);
				for (const T of Targets) if (T.bResting && this.DistanceTo(T) > f(f(f(Outer * T.SizeScale) * .5) + max(0, this.Reach()))) T.bResting = false;
			}
			Restart() {
				// The set starts over, so hits already made in it are given back.
				let Undone = 0;
				for (const T of this.Targets) { Undone += T.bDone ? 1 : 0; T.bDone = T.bResting = false; }
				if (Undone > 0 && this.Result.Hits >= Undone) { this.ScoreSum = f(this.ScoreSum * f((this.Result.Hits - Undone) / this.Result.Hits)); this.Result.Hits -= Undone; }
				this.ResetMarker();
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary) return;
				if (this.D.Trigger === 'HoldAndRelease') {
					if (bPressed) this.bMoving = true;
					else if (this.bMoving) this.Judge();
				} else if (bPressed) {
					if (!this.bMoving) { this.bMoving = true; this.Emit('Tick'); }
					else this.Judge();
				}
			}
			Judge() {
				const D = this.D, Targets = this.Targets, Next = this.GetNextTarget();
				let Found = -1, Which = -1, Nearest = 2;
				for (let i = 0; i < Targets.length; ++i) {
					const T = Targets[i];
					if (T.bDone || (Next !== -1 && i !== Next && !T.bDecoy)) continue;
					const Distance = this.DistanceTo(T);
					const B = Band.Find(D.Bands, Distance, f(this.TargetScale * T.SizeScale), this.Reach());
					if (B === -1 || Distance >= Nearest) continue;
					if (T.bResting) return;
					Nearest = Distance; Found = i; Which = B;
				}
				const bAttemptEnds = D.Trigger === 'HoldAndRelease' || D.MaxTrips > 0;
				if (Found === -1 || Targets[Found].bDecoy) {
					if (this.Miss() && bAttemptEnds) this.Restart();
					return;
				}
				this.HitBand(D.Bands[Which]);
				if (this.Result.Hits >= this.HitsNeeded) { this.Finish(true); return; }
				Targets[Found].bResting = true;
				this.Rate = f(this.Rate * f(D.SpeedPerHit));
				this.TargetScale = f(this.TargetScale * f(D.SizePerHit));
				if (D.bReverseOnHit) {
					// Turn round on the spot: find the point of the return trip that is here.
					let Low = 0, High = 1;
					const Want = f(1 - Eased(D, this.Trip));
					for (let i = 0; i < 24; ++i) { const Mid = f(f(Low + High) * .5); if (Eased(D, Mid) < Want) Low = Mid; else High = Mid; }
					this.Trip = min(High, f(.9999));
					this.Direction = -this.Direction;
				}
				let bSetDone = true;
				if (D.bHitEveryTarget) {
					Targets[Found].bDone = true;
					bSetDone = !Targets.some(T => !T.bDecoy && !T.bDone);
				}
				if (bSetDone) {
					for (const T of Targets) T.bDone = false;
					if (bAttemptEnds) this.ResetMarker();
					if (D.bMoveTargetsOnHit && D.bRandomTargets) this.PlaceTargets();
				}
				this.LastDistance = 1;
			}
			OnAutoPlay(Dt) {
				const D = this.D, Targets = this.Targets, bHold = D.Trigger === 'HoldAndRelease';
				if (!this.bMoving) { if (this.IsHeld(Btn.Primary)) this.Release(Btn.Primary); else if (bHold) this.Press(Btn.Primary); else this.Tap(Btn.Primary); return; }
				const Next = this.GetNextTarget(), Best = Band.SmallestIndex(D.Bands);
				let Goal = -1, Distance = 2;
				for (let i = 0; i < Targets.length; ++i) {
					const T = Targets[i];
					if (T.bDecoy || T.bDone || T.bResting || (Next !== -1 && i !== Next)) continue;
					if (this.DistanceTo(T) < Distance) { Distance = this.DistanceTo(T); Goal = i; }
				}
				if (Goal === -1) { this.LastDistance = 1; return; }
				const Scale = f(this.TargetScale * Targets[Goal].SizeScale);
				const Which = Band.Find(D.Bands, Distance, Scale, this.Reach());
				if (Which !== -1 && ((Which === Best && Distance < f(f(f(D.Bands[Best].Size) * Scale) * f(.2))) || Distance > this.LastDistance)) {
					if (bHold) this.Release(Btn.Primary); else this.Tap(Btn.Primary);
					return;
				}
				this.LastDistance = Distance;
			}
		},
	});

	// ------------------------------------------------------------------ Notes

	const Two = [Btn.Left, Btn.Right], Three = [Btn.Left, Btn.Down, Btn.Right], Four = [Btn.Left, Btn.Down, Btn.Up, Btn.Right];
	function LaneButton(Lane, LaneCount) {
		if (LaneCount <= 1) return Btn.Primary;
		Lane = clamp(Lane, 0, min(LaneCount, 4) - 1);
		return LaneCount === 2 ? Two[Lane] : LaneCount === 3 ? Three[Lane] : Four[Lane];
	}

	SC.define('SkillCheckNotes', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Notes = []; this.Approach = 1; }
			LaneButton(Lane, LaneCount) { return LaneButton(Lane, LaneCount); }
			OnBegin() {
				const D = this.D, Notes = this.Notes;
				this.Approach = f(f(D.ApproachSeconds) / this.Speed);
				const Add = (Time, Lane) => Notes.push({ Lane: clamp(Lane, 0, D.Lanes - 1), Position: 0, bJudged: false, bHit: false, Time: f(this.Approach + f(Time / this.Speed)) });
				if (D.Pattern.length) {
					for (const Note of D.Pattern) Add(f(Note.Time), Note.Lane);
					Notes.sort((A, B) => A.Time - B.Time);
				} else {
					const Beat = f(60 / f(D.BeatsPerMinute));
					let Last = -1;
					for (let b = 0; Notes.length < D.NoteCount; ++b) {
						let Lane = this.Random.RandRange(0, D.Lanes - 1);
						if (Lane === Last && this.Random.FRand() < f(.6)) Lane = (Lane + 1) % D.Lanes;
						Add(f(b * Beat), Lane);
						Last = Lane;
						if (Notes.length < D.NoteCount && this.Random.FRand() < f(D.OffbeatChance)) { Last = (Lane + 1) % D.Lanes; Add(f(f(b + .5) * Beat), Last); }
					}
				}
			}
			GetProgress() {
				let Judged = 0;
				for (const N of this.Notes) Judged += N.bJudged ? 1 : 0;
				return f(Judged / max(1, this.Notes.length));
			}
			OnStep(Dt) {
				const Late = f(f(largest(this.D.Bands) * this.Size) * .5);
				let bAllJudged = true;
				for (const N of this.Notes) {
					const Past = f(this.Elapsed - N.Time);
					N.Position = f(1 + f(Past / this.Approach));
					if (!N.bJudged && Past > Late) {
						N.bJudged = true;
						if (!this.Miss()) return;
					}
					bAllJudged = bAllJudged && N.bJudged;
				}
				if (bAllJudged) this.Finish(true);
			}
			OnButton(Button, bPressed) {
				if (!bPressed) return;
				const D = this.D;
				let bLaneButton = false;
				for (let i = 0; i < D.Lanes; ++i) bLaneButton = bLaneButton || LaneButton(i, D.Lanes) === Button;
				if (!bLaneButton) return;
				for (const N of this.Notes) {  // sorted, so the oldest waiting note in the lane is judged first
					if (N.bJudged || LaneButton(N.Lane, D.Lanes) !== Button) continue;
					const Which = Band.Find(D.Bands, abs(f(this.Elapsed - N.Time)), this.Size);
					if (Which === -1) break;
					N.bJudged = N.bHit = true;
					this.HitBand(D.Bands[Which]);
					return;
				}
				if (D.bPunishEmptyPresses) this.Miss();
			}
			OnAutoPlay(Dt) {
				const Notes = this.Notes;
				for (let i = 0; i < Notes.length && this.IsRunning(); ++i) if (!Notes[i].bJudged && this.Elapsed >= f(Notes[i].Time - Dt)) this.Tap(LaneButton(Notes[i].Lane, this.D.Lanes));
			}
		},
	});

	// ------------------------------------------------------------------ Reaction

	SC.define('SkillCheckReaction', {
		getBands: D => D.Bands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.bSignal = false; this.bFeint = false; this.Reaction = 0; this.LastReaction = 0;
				this.Wait = 0; this.FeintAt = -1; this.Waited = 0;
			}
			GetProgress() { return f(this.Result.Hits / max(1, this.D.Rounds)); }
			OnBegin() { this.NextRound(); }
			NextRound() {
				const D = this.D;
				this.bSignal = this.bFeint = false;
				this.Reaction = this.Waited = 0;
				this.Wait = f(this.Random.FRandRange(f(D.ShortestWait), max(f(D.ShortestWait), f(D.LongestWait))));
				this.FeintAt = this.Random.FRand() < f(D.FeintChance) ? f(this.Wait * this.Random.FRandRange(.25, f(.55))) : -1;
				if (this.FeintAt >= 0) this.Wait = max(this.Wait, f(f(this.FeintAt + f(D.FeintSeconds)) + f(.4)));
			}
			/** Size is a whole window here, not a width around a centre. */
			Judge(Seconds) { return Band.Find(this.D.Bands, Seconds, f(this.Size * 2)); }
			OnStep(Dt) {
				if (this.bSignal) {
					this.Reaction = f(this.Reaction + Dt);
					if (this.Judge(this.Reaction) === -1 && this.Miss()) this.NextRound();
					return;
				}
				this.Waited = f(this.Waited + Dt);
				const bWasFeint = this.bFeint;
				this.bFeint = this.FeintAt >= 0 && this.Waited >= this.FeintAt && this.Waited < f(this.FeintAt + f(this.D.FeintSeconds));
				if (this.bFeint && !bWasFeint) this.Emit('Warning', '', .5);
				if (this.Waited >= this.Wait) { this.bSignal = true; this.Emit('Tick'); }
			}
			OnButton(Button, bPressed) {
				if (Button !== Btn.Primary || !bPressed) return;
				const Which = this.bSignal ? this.Judge(this.Reaction) : -1;
				if (Which === -1) { if (this.Miss()) this.NextRound(); return; }
				this.LastReaction = this.Reaction;
				this.HitBand(this.D.Bands[Which]);
				if (this.Result.Hits >= this.D.Rounds) this.Finish(true);
				else this.NextRound();
			}
			OnAutoPlay(Dt) { if (this.bSignal && this.Reaction > f(.15)) this.Tap(Btn.Primary); }
		},
	});

	// ------------------------------------------------------------------ Control

	SC.define('SkillCheckControl', {
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Value = .5; this.Velocity = 0; this.Zone = .5; this.ZoneSize = f(.3); this.Progress = 0; this.Strain = 0;
				this.bInZone = false; this.bSurging = false; this.bSurgeComing = false;
				this.Shove = 0; this.ShoveLeft = 0; this.RoamGoal = .5; this.RoamLeft = 0; this.SurgeLeft = 0; this.InZoneSeconds = 0; this.ZoneVelocity = 0;
			}
			GetProgress() { return this.Progress; }
			OnBegin() {
				const D = this.D;
				this.Value = f(D.StartValue);
				this.Velocity = 0;
				this.Zone = this.RoamGoal = f(D.ZoneCenter);
				this.ZoneSize = min(1, f(f(D.ZoneSize) * this.Size));
				this.Progress = f(D.StartProgress);
				this.Strain = 0;
				this.SurgeLeft = f(D.SurgeEvery);
				this.bSurging = this.bSurgeComing = false;
			}
			/** A mistake that ends the attempt; play resumes from the start if any are left. */
			Slip() { if (this.Miss()) this.OnBegin(); }
			OnStep(Dt) {
				const D = this.D, Speed = this.Speed, Random = this.Random;

				// The world gets rougher with difficulty; the player's own push does not change.
				let Force = f(-f(D.Gravity) + f(f(f(f(D.Instability) * Speed) * f(this.Value - .5)) * 2));
				if (D.Drift > 0) {
					if ((this.ShoveLeft = f(this.ShoveLeft - Dt)) <= 0) { this.ShoveLeft = f(f(D.DriftSeconds) * Random.FRandRange(f(.6), f(1.4))); this.Shove = f(Random.FRandRange(-1, 1) * f(D.Drift) * Speed); }
					Force = f(Force + this.Shove);
				}
				if (D.SurgeEvery > 0) {
					this.SurgeLeft = f(this.SurgeLeft - Dt);
					if (!this.bSurging && !this.bSurgeComing && this.SurgeLeft <= f(D.SurgeWarning)) { this.bSurgeComing = true; this.Emit('Warning'); }
					if (!this.bSurging && this.SurgeLeft <= 0) { this.bSurging = true; this.bSurgeComing = false; this.SurgeLeft = f(.45); }
					else if (this.bSurging && this.SurgeLeft <= 0) { this.bSurging = false; this.SurgeLeft = f(f(D.SurgeEvery) * Random.FRandRange(f(.6), f(1.4)) / Speed); }
					if (this.bSurging) Force = f(Force + f(f(D.SurgePush) * Speed));
				}
				Force = f(Force + f(f(D.Push) * (D.Steering === 'Axis' ? f(this.Axis.X) : this.IsHeld(Btn.Primary) ? 1 : 0)));
				this.Velocity = f(this.Velocity + f(Force * Dt));
				this.Velocity = f(this.Velocity * max(0, f(1 - f(f(D.Damping) * Dt))));
				this.Value = f(this.Value + f(this.Velocity * Dt));
				if (this.Value <= 0 || this.Value >= 1) {
					if (D.bFailAtEnds) { this.Value = clamp(this.Value, 0, 1); this.Slip(); return; }
					this.Value = clamp(this.Value, 0, 1);
					this.Velocity = f(this.Velocity * -.25);
				}

				if (D.ZoneRoam > 0) {
					if ((this.RoamLeft = f(this.RoamLeft - Dt)) <= 0) {
						this.RoamLeft = f(Random.FRandRange(.5, f(1.6)) / f(f(D.ZoneSpeed) * Speed));
						this.RoamGoal = f(clamp(f(D.ZoneCenter) + Random.FRandRange(-1, 1) * f(D.ZoneRoam), 0, 1));
					}
					const Before = this.Zone;
					this.Zone = interpToF(this.Zone, this.RoamGoal, Dt, f(f(f(1.8) * f(D.ZoneSpeed)) * Speed));
					this.ZoneVelocity = f(f(this.Zone - Before) / Dt);
				}

				const bWasIn = this.bInZone;
				this.bInZone = abs(f(this.Value - this.Zone)) <= f(this.ZoneSize * .5);
				if (this.bInZone && !bWasIn) this.Emit('Tick', '', f(.4));
				if (this.bInZone) this.InZoneSeconds = f(this.InZoneSeconds + Dt);
				this.Progress = clamp(f(this.Progress + f(Dt * (this.bInZone ? f(f(D.GainPerSecond) * (D.bGainFollowsValue ? this.Value : 1)) : -f(D.LossPerSecond)))), 0, 1);

				if (this.Value > f(D.StrainAbove)) {
					if (this.Strain <= 0) this.Emit('Warning');
					this.Strain = f(this.Strain + f(f(Dt / f(D.StrainSeconds)) * max(1, Speed)));
				} else this.Strain = max(0, f(this.Strain - f(f(Dt / f(D.StrainSeconds)) * f(.7))));

				if (this.Strain >= 1) { this.Strain = 1; this.Slip(); }
				else if (D.bFailWhenEmpty && this.Progress <= 0) this.Slip();
				else if (this.Progress >= 1) {
					// Quality is how much of the time was spent in the zone.
					this.Result.Hits = 1;
					this.ScoreSum = f(f(this.InZoneSeconds / max(f(.01), this.Elapsed)) * (1 + this.Result.Misses));
					this.Finish(true);
				}
			}
			OnAutoPlay(Dt) {
				const D = this.D, Zone = this.Zone, StrainAbove = f(D.StrainAbove);
				// Aim a little low in a zone that touches the strain limit.
				const Top = this.bSurgeComing || this.bSurging ? f(Zone - f(this.ZoneSize * f(.4))) : StrainAbove < 1 ? min(Zone, f(StrainAbove - min(f(.1), f(this.ZoneSize * f(.3))))) : Zone;
				const Error = f(Top - this.Value), Rush = f(this.Velocity - this.ZoneVelocity);
				if (D.Steering === 'Axis') this.SetAxis(V(f(floor(f(f(clamp(f(f(Error * 14) - f(Rush * 5)), -1, 1) * 20) + .5)) / 20), 0));
				// Let go early enough to coast to a stop.
				else if (f(Error - f(Rush * f(f(.1) + f(f(.5 * abs(Rush)) / max(f(.3), Rush > 0 ? f(D.Gravity) : f(f(D.Push) - f(D.Gravity))))))) > 0) this.Press(Btn.Primary);
				else this.Release(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ Effort

	SC.define('SkillCheckEffort', {
		getBands: D => D.Style === 'Rhythm' ? D.Bands : DefaultBands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Progress = 0; this.NextButton = Btn.Primary; this.BeatPhase = 0; this.SincePress = 10;
				this.AssistClock = 0; this.PlayClock = 0; this.LastBeat = 0;
			}
			GetProgress() { return this.Progress; }
			BeatSeconds() { return f(60 / f(f(this.D.BeatsPerMinute) * this.Speed)); }
			OnBegin() {
				this.Progress = f(this.D.StartProgress);
				this.NextButton = this.D.Style === 'Alternate' ? Btn.Left : Btn.Primary;
			}
			Push(Amount) {
				this.Progress = clamp(f(this.Progress + Amount), 0, 1);
				if (this.Progress < 1) return;
				if (this.D.Style !== 'Rhythm') {
					// Quality is how much time was left over.
					this.Result.Hits = 1;
					this.ScoreSum = f((this.TimeLimit > 0 ? clamp(f(f(.35) + f(f(1.3) * f(1 - f(this.Elapsed / this.TimeLimit)))), 0, 1) : 1) * (1 + this.Result.Misses));
				}
				this.Finish(true);
			}
			Slip() {
				if (!this.Miss()) return;
				this.Progress = max(0, f(this.Progress - f(this.D.MistakeLoss)));
			}
			OnStep(Dt) {
				const D = this.D;
				this.SincePress = f(this.SincePress + Dt);
				if (D.Style === 'Rhythm') this.BeatPhase = f(frac(f(this.Elapsed / this.BeatSeconds())));
				else if (this.Params.Accessibility.bHoldInsteadOfMash) {
					const bHolding = this.IsHeld(Btn.Primary) || this.IsHeld(Btn.Left) || this.IsHeld(Btn.Right);
					this.AssistClock = bHolding ? f(this.AssistClock + Dt) : 0;
					if (this.AssistClock > f(.11)) { this.AssistClock = f(this.AssistClock - f(.11)); this.SincePress = 0; this.Push(f(D.GainPerPress)); if (!this.IsRunning()) return; }
				}
				this.Progress = max(0, f(this.Progress - f(f(f(f(D.DecayPerSecond) + f(f(D.DecayNearFull) * this.Progress)) * this.Speed) * Dt)));
				// Give the player a moment to get going before an empty meter counts.
				if (D.bFailWhenEmpty && this.Progress <= 0 && this.Elapsed > 1) this.Finish(false);
			}
			OnButton(Button, bPressed) {
				if (!bPressed) return;
				const D = this.D;
				if (D.Style === 'Alternate') {
					if (Button !== Btn.Left && Button !== Btn.Right) return;
					// Both keys at once is not alternating.
					if (Button !== this.NextButton || this.SincePress < f(.035)) { if (!this.Params.Accessibility.bHoldInsteadOfMash) { this.Progress = max(0, f(this.Progress - f(D.MistakeLoss))); this.Emit('Warning', '', f(.4)); } return; }
					this.NextButton = Button === Btn.Left ? Btn.Right : Btn.Left;
				} else if (Button !== Btn.Primary) return;
				this.SincePress = 0;
				if (D.Style !== 'Rhythm') { this.Emit('Tick', '', this.Progress); this.Push(f(D.GainPerPress)); return; }

				const Beat = this.BeatSeconds();
				const Nearest = floor(f(this.Elapsed / Beat) + .5);
				const Which = Nearest > this.LastBeat ? Band.Find(D.Bands, abs(f(this.Elapsed - f(Nearest * Beat))), this.Size) : -1;
				if (Which === -1) { this.Slip(); return; }
				this.LastBeat = Nearest;
				this.HitBand(D.Bands[Which]);
				this.Push(f(f(D.GainPerPress) * f(D.Bands[Which].Score)));
			}
			OnAutoPlay(Dt) {
				if (this.D.Style === 'Rhythm') {
					const Beat = floor(f(this.Elapsed / this.BeatSeconds()) + .5);
					if (Beat > this.LastBeat && this.Elapsed >= f(f(Beat * this.BeatSeconds()) - Dt)) this.Tap(Btn.Primary);
				} else if ((this.PlayClock = f(this.PlayClock + Dt)) > f(.15)) { this.PlayClock = 0; this.Tap(this.NextButton); }
			}
		},
	});

	// ------------------------------------------------------------------ Sequence

	SC.define('SkillCheckSequence', {
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Shown = []; this.Entered = 0; this.Round = 0; this.bShowing = false; this.Lit = -1; this.PressTimeLeft = 1;
				this.Clock = 0; this.PlayClock = 0;
			}
			GetAnswer(Index) {
				if (!(Index >= 0 && Index < this.Shown.length)) return Btn.Up;
				const First = Btn.Up;
				return this.D.bOpposite ? First + (this.Shown[Index] - First + 2) % 4 : this.Shown[Index];
			}
			/** True when the player may see this step now. */
			IsStepVisible(Index) {
				switch (this.D.Reveal) {
				case 'OneByOne': return this.bShowing ? Index === this.Lit : Index < this.Entered;
				case 'ShowThenHide': return this.bShowing || Index < this.Entered;
				default: return true;
				}
			}
			GetProgress() { return f(f(this.Round + f(this.Entered / max(1, this.Shown.length))) / max(1, this.D.Rounds)); }
			OnBegin() { this.Round = 0; this.StartRound(); }
			StartRound() {
				const D = this.D, First = Btn.Up, Want = D.Fixed.length ? D.Fixed.length : max(1, D.Length + this.Round * D.GrowPerRound);
				if (D.Reveal !== 'OneByOne' || this.Shown.length > Want) this.Shown = [];
				const Shown = this.Shown;
				while (Shown.length < Want) {
					let Next = D.Fixed.length ? Btn[D.Fixed[Shown.length]] : First + this.Random.RandRange(0, 3);
					// Three the same in a row is dull and easy to miscount.
					const N = Shown.length;
					if (!D.Fixed.length && N > 1 && Shown[N - 1] === Next && Shown[N - 2] === Next) Next = First + (Next - First + this.Random.RandRange(1, 3)) % 4;
					Shown.push(clamp(Next, Btn.Up, Btn.Left));
				}
				this.Entered = 0;
				this.Clock = 0;
				this.Lit = -1;
				this.PressTimeLeft = 1;
				this.bShowing = D.Reveal !== 'Visible';
			}
			OnStep(Dt) {
				const D = this.D, Shown = this.Shown;
				this.Clock = f(this.Clock + Dt);
				const Each = f(f(D.ShowSeconds) / this.Speed);
				if (this.bShowing) {
					// Time spent watching is not the player's to lose.
					if (this.TimeLimit > 0) this.TimeLimit = f(this.TimeLimit + Dt);
					if (D.Reveal === 'OneByOne') {
						const At = f(this.Clock / Each), Index = floor(At), Before = this.Lit;
						this.Lit = Index < Shown.length && f(frac(At)) < f(.72) ? Index : -1;
						if (this.Lit >= 0 && this.Lit !== Before) this.Emit('Tick', '', f(f(.3) + f(f(.15) * (Shown[this.Lit] - Btn.Up))));
					}
					if (this.Clock >= f(Each * Shown.length)) { this.bShowing = false; this.Lit = -1; this.Clock = 0; }
				} else if (D.SecondsPerPress > 0) {
					const Allowed = f(f(D.SecondsPerPress) / this.Speed);
					this.PressTimeLeft = clamp(f(1 - f(this.Clock / Allowed)), 0, 1);
					if (this.Clock >= Allowed && !this.Params.Accessibility.bNoTimeLimits) this.Mistake();
				}
			}
			Mistake() {
				if (!this.Miss()) return;
				this.Clock = 0;
				if (!this.D.bRestartOnMistake) return;
				this.Entered = 0;
				this.bShowing = this.D.Reveal !== 'Visible';
			}
			OnButton(Button, bPressed) {
				if (!bPressed || this.bShowing || Button < Btn.Up || Button > Btn.Left) return;
				if (Button !== this.GetAnswer(this.Entered)) { this.Mistake(); return; }
				++this.Entered;
				this.Clock = 0;
				this.Hit('', 1, f(f(.3) + f(f(.15) * (Button - Btn.Up))));
				if (this.Entered < this.Shown.length) return;
				if (++this.Round >= this.D.Rounds) { this.Entered = 0; this.Finish(true); }
				else this.StartRound();
			}
			OnAutoPlay(Dt) {
				if (!this.bShowing && (this.PlayClock = f(this.PlayClock + Dt)) > f(.28)) { this.PlayClock = 0; this.Tap(this.GetAnswer(this.Entered)); }
			}
		},
	});

	// ------------------------------------------------------------------ Search

	SC.define('SkillCheckSearch', {
		usesPointer: D => D.Mode === 'HotAndCold',
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Position = V(.5, .5); this.Spot = V(.5, .5); this.Closeness = 0; this.Stage = 0; this.Turn = 0; this.Strain = 0; this.Match = 0; this.Guesses = [];
				this.Notch = 0; this.DriftGoal = V(.5, .5); this.DriftLeft = 0;
				/** The spot may wander onto a player who has not moved; that must not win. */
				this.bTouched = false;
			}
			IsFlat() { return this.D.Mode === 'HotAndCold' || this.D.Mode === 'Tune'; }
			OnBegin() {
				if (this.D.Mode === 'SafeDial') this.Position = V(0, .5);
				this.HideSpot();
			}
			HideSpot() {
				const Old = this.Spot, Random = this.Random;
				for (let Try = 0; Try < 40; ++Try) {
					const Y = this.IsFlat() ? Random.FRandRange(f(.08), f(.92)) : .5, X = Random.FRandRange(f(.08), f(.92));
					this.Spot = V(X, Y);
					if (dist(this.Spot, this.Position) > .22 && (this.Stage === 0 || dist(this.Spot, Old) > .2)) break;
				}
				this.DriftGoal = this.Spot;
				this.Turn = this.Strain = this.Match = 0;
				this.Guesses = [];
			}
			Distance() {
				const P = this.Position, S = this.Spot;
				switch (this.D.Mode) {
				case 'SafeDial': { const D = f(abs(P.X - S.X)); return min(D, f(1 - D)); }
				case 'Tune': return f(max(abs(P.X - S.X), abs(P.Y - S.Y)));
				default: return f(dist(P, S));
				}
			}
			GetProgress() {
				const D = this.D;
				return f(f(this.Stage + (D.Mode === 'Lockpick' ? this.Turn : D.Mode === 'Tune' ? this.Match : 0)) / max(1, D.Stages));
			}
			OnSteer() { this.bTouched = true; }
			OnPointer(Value) { if (this.D.Mode === 'HotAndCold') this.Position = Value; }
			Found() {
				// Quality drops with every wrong guess or broken pick.
				this.Hit('', 1);
				if (++this.Stage >= this.D.Stages) { this.Stage = this.D.Stages; this.Turn = this.Match = 0; this.Finish(true); return; }
				this.HideSpot();
			}
			OnStep(Dt) {
				const D = this.D, Random = this.Random;
				const Half = f(f(f(D.SpotSize) * this.Size) * .5);
				const bTurning = D.Mode === 'Lockpick' && this.IsHeld(Btn.Primary);

				let { X, Y } = this.Position;
				if (!bTurning && this.Turn <= 0) {
					X += this.Axis.X * f(D.MoveSpeed) * Dt;
					if (this.IsFlat()) Y -= this.Axis.Y * f(D.MoveSpeed) * Dt;
				}
				if (D.Mode === 'SafeDial') X = frac(X + 1);
				this.Position = V(clamp(X, 0, 1), clamp(Y, 0, 1));

				if (D.Mode === 'Tune' && D.SpotDrift > 0) {
					if ((this.DriftLeft = f(this.DriftLeft - Dt)) <= 0) { this.DriftLeft = f(Random.FRandRange(f(.8), f(1.8))); const GoalY = Random.FRandRange(f(.1), f(.9)), GoalX = Random.FRandRange(f(.1), f(.9)); this.DriftGoal = V(GoalX, GoalY); }
					const To = sub(this.DriftGoal, this.Spot);
					this.Spot = add(this.Spot, mul(norm(To), min(len(To), f(f(f(D.SpotDrift) * this.Speed) * Dt))));
				}

				const Away = this.Distance();
				this.Closeness = Away <= Half ? 1 : clamp(f(1 - f(f(Away - Half) / max(f(.01), f(D.HintRange)))), 0, f(.98));

				switch (D.Mode) {
				case 'Lockpick': {
					// The lock only turns as far as the pick is right.
					const Limit = this.Closeness >= 1 ? 1 : f(this.Closeness * f(.85));
					if (bTurning && this.Turn < Limit) this.Turn = min(Limit, f(this.Turn + f(Dt / f(D.TurnSeconds))));
					else if (!bTurning) this.Turn = max(0, f(this.Turn - f(Dt * 3)));
					if (bTurning && this.Closeness < 1 && this.Turn >= Limit) {
						if (this.Strain <= 0) this.Emit('Warning');
						this.Strain = f(this.Strain + f(f(Dt / f(D.PickStrength)) * this.Speed));
						if (this.Strain >= 1) { this.Strain = this.Turn = 0; this.Miss(); }
					} else if (this.Turn >= 1) this.Found();
					break;
				}
				case 'SafeDial': {
					const Now = floor(this.Position.X * 40);
					if (Now !== this.Notch) { this.Notch = Now; this.Emit('Tick', '', this.Closeness); }
					break;
				}
				case 'Tune':
					this.Match = this.Closeness >= 1 && this.bTouched ? f(this.Match + f(Dt / max(f(.01), f(D.HoldSeconds)))) : max(0, f(this.Match - f(Dt * 1.5)));
					if (this.Match >= 1) this.Found();
					break;
				}
			}
			OnButton(Button, bPressed) {
				const Mode = this.D.Mode;
				if (Button !== Btn.Primary || !bPressed || (Mode !== 'SafeDial' && Mode !== 'HotAndCold')) return;
				if (this.Distance() <= f(f(f(this.D.SpotSize) * this.Size) * .5)) { this.Found(); return; }
				if (Mode === 'HotAndCold') this.Guesses.push(V(this.Position.X, this.Position.Y));
				this.Miss();
			}
			OnAutoPlay(Dt) {
				const D = this.D, To = sub(this.Spot, this.Position);
				if (D.Mode === 'SafeDial' && abs(To.X) > .5) To.X -= SC.sign(To.X);
				const Full = f(D.MoveSpeed) * .06;  // ease off when close
				const bThere = this.Distance() < f(f(f(D.SpotSize) * this.Size) * f(.2));
				this.SetAxis(bThere ? V(0, 0) : V(clamp(To.X / Full, -1, 1), clamp(-To.Y / Full, -1, 1)));
				if (D.Mode === 'Lockpick') { if (bThere) this.Press(Btn.Primary); else this.Release(Btn.Primary); }
				else if (bThere && D.Mode !== 'Tune') this.Tap(Btn.Primary);
			}
		},
	});

	// ------------------------------------------------------------------ Aim

	/** The path as evenly spaced points. */
	function MakePath(D) {
		let P = [];
		const Polar = (Turns, Radius) => V(.5 + Radius * Math.sin(Turns * DOUBLE_TWO_PI), .5 - Radius * Math.cos(Turns * DOUBLE_TWO_PI));
		switch (D.Shape) {
		case 'Circle': for (let i = 0; i <= 64; ++i) P.push(Polar(i / 64, .36)); break;
		case 'Triangle': for (let i = 0; i <= 3; ++i) P.push(Polar(i / 3, .4)); break;
		case 'Star': for (let i = 0; i <= 5; ++i) P.push(Polar(i * .4, .42)); break;
		case 'Spiral': for (let i = 0; i <= 96; ++i) P.push(Polar(i / 96 * 2.5, .06 + .36 * i / 96)); break;
		case 'Zigzag': P = [V(.08, .75), V(.25, .25), V(.42, .75), V(.58, .25), V(.75, .75), V(.92, .25)]; break;
		case 'Rune': P = [V(.3, .9), V(.3, .12), V(.72, .3), V(.3, .5), V(.74, .88)]; break;
		case 'Custom': P = D.CustomShape; break;
		}
		if (P.length < 2) P = [V(.1, .5), V(.9, .5)];

		let Total = 0;
		for (let i = 1; i < P.length; ++i) Total += dist(P[i - 1], P[i]);
		const Count = 256, Out = [];
		let Segment = 1, Before = 0;
		for (let i = 0; i <= Count; ++i) {
			const Want = Total * i / Count;
			let Length = dist(P[Segment - 1], P[Segment]);
			while (Segment < P.length - 1 && Before + Length < Want) { Before += Length; ++Segment; Length = dist(P[Segment - 1], P[Segment]); }
			Out.push(lerpv(P[Segment - 1], P[Segment], Length > 0 ? clamp((Want - Before) / Length, 0, 1) : 0));
		}
		return Out;
	}

	SC.define('SkillCheckAim', {
		usesPointer: D => D.Mode !== 'Rings',
		getBands: D => D.Mode === 'Targets' ? D.Bands : DefaultBands,
		Instance: class extends SC.Check {
			constructor(D, params) {
				super(D, params);
				this.Cursor = V(.5, .5); this.Targets = []; this.Path = []; this.Traced = 0; this.bDrawing = false; this.Rings = []; this.SelectedRing = 0;
				this.Goal = V(.5, .5); this.Spawned = 0; this.Resolved = 0; this.SpawnLeft = 0; this.Deviation = 0; this.Aligned = 0; this.PlayClock = 0;
				this.DeviationSamples = 0; this.bStrayed = false;
			}
			MakePath() { return MakePath(this.D); }
			IsPath() { return this.D.Mode === 'Trace' || this.D.Mode === 'Corridor'; }
			GetPathWidth() { return f(f(this.D.PathWidth) * this.Size); }
			OnBegin() {
				const D = this.D;
				if (this.IsPath()) { this.Path = MakePath(D); this.Traced = 0; }
				if (D.Mode === 'Rings') {
					for (let i = 0; i < max(1, D.RingCount); ++i) this.Rings.push(f(this.Random.FRandRange(f(.15), f(.85))));
				}
			}
			GetProgress() {
				const D = this.D;
				if (D.Mode === 'Targets') return f(this.Resolved / max(1, D.TargetCount));
				if (this.IsPath()) return this.Traced;
				let Good = 0;
				for (let i = 0; i < this.Rings.length; ++i) Good += this.IsRingAligned(i) ? 1 : 0;
				return f(Good / max(1, this.Rings.length));
			}
			GetPathPoint(Along) {
				const Path = this.Path;
				if (Path.length < 2) return V(.5, .5);
				const At = f(clamp(f(Along), 0, 1) * (Path.length - 1));
				const i = min(floor(At), Path.length - 2);
				return lerpv(Path[i], Path[i + 1], f(At - i));
			}
			OnPointer(Value) {
				if (this.D.Mode === 'Rings') return;
				this.Goal = Value;
				// Paths follow at a limited speed, so nothing can be skipped by jumping.
				if (!this.IsPath()) this.Cursor = Value;
			}
			OnStep(Dt) {
				const D = this.D, Axis = this.Axis;
				if (D.Mode !== 'Rings' && !(abs(Axis.X) <= f(1e-4) && abs(Axis.Y) <= f(1e-4))) {
					const Stick = f(D.StickSpeed);
					this.Goal = V(clamp(this.Cursor.X + Axis.X * Stick * Dt, 0, 1), clamp(this.Cursor.Y + -Axis.Y * Stick * Dt, 0, 1));
					this.Cursor = this.Goal;
				}
				switch (D.Mode) {
				case 'Targets': this.StepTargets(Dt); break;
				case 'Rings': this.StepRings(Dt); break;
				default: this.StepPath(Dt); break;
				}
			}
			Spawn() {
				const D = this.D, Random = this.Random, T = { Position: V(.5, .5), Life: 1, Velocity: V(0, 0) };
				const Margin = clamp(f(f(f(largest(D.Bands) * this.Size) * .5) + f(.02)), 0, f(.45)), Far = f(1 - Margin);
				for (let Try = 0; Try < 30; ++Try) {
					const Y = Random.FRandRange(Margin, Far), X = Random.FRandRange(Margin, Far);
					T.Position = V(X, Y);
					if (dist(T.Position, this.Cursor) > .2 && !this.Targets.some(O => dist(O.Position, T.Position) < Margin * 2.2)) break;
				}
				const Angle = f(Random.FRandRange(0, TWO_PI));
				T.Velocity = mul(mul(V(f(Math.cos(Angle)), f(Math.sin(Angle))), f(D.TargetSpeed)), this.Speed);
				this.Targets.push(T);
				++this.Spawned;
			}
			StepTargets(Dt) {
				const D = this.D, Targets = this.Targets;
				const Margin = f(f(largest(D.Bands) * this.Size) * .5), Far = f(1 - Margin);
				for (let i = Targets.length - 1; i >= 0; --i) {
					const T = Targets[i];
					T.Life = f(T.Life - f(f(Dt * this.Speed) / f(D.TargetSeconds)));
					T.Position = add(T.Position, mul(T.Velocity, Dt));
					let { X, Y } = T.Velocity;
					if ((T.Position.X < Margin && X < 0) || (T.Position.X > Far && X > 0)) X *= -1;
					if ((T.Position.Y < Margin && Y < 0) || (T.Position.Y > Far && Y > 0)) Y *= -1;
					T.Velocity = V(X, Y);
					if (T.Life > 0) continue;
					Targets.splice(i, 1);
					++this.Resolved;
					if (!this.Miss()) return;
				}
				this.SpawnLeft = f(this.SpawnLeft - Dt);
				if (this.Spawned < D.TargetCount && Targets.length < D.AtOnce && this.SpawnLeft <= 0) { this.Spawn(); this.SpawnLeft = D.AtOnce > 1 ? f(f(f(f(D.TargetSeconds) / this.Speed) / D.AtOnce) * f(.8)) : f(.12); }
				if (this.Resolved >= D.TargetCount) this.Finish(true);
			}
			StepPath(Dt) {
				const D = this.D, Move = sub(this.Goal, this.Cursor);
				this.Cursor = add(this.Cursor, mul(norm(Move), min(len(Move), 5 * Dt)));

				const Half = f(this.GetPathWidth() * .5);
				const bWants = !D.bHoldToDraw || this.IsHeld(Btn.Primary);
				if (!this.bDrawing) {
					// Pick the line up where it was left.
					if (bWants && dist(this.Cursor, this.GetPathPoint(this.Traced)) <= max(Half, f(.03))) { this.bDrawing = true; this.bStrayed = false; this.Emit('Tick'); }
					return;
				}
				if (!bWants) { this.bDrawing = false; return; }

				// Look only a little way ahead, so crossing lines cannot be used as shortcuts.
				const Window = f(.035);
				let Best = 1e9, BestAt = this.Traced;
				for (let A = max(0, f(this.Traced - f(.01))), End = f(min(1, f(this.Traced + Window)) + f(1e-4)); A <= End; A = f(A + f(.002))) {
					const Away = f(dist(this.Cursor, this.GetPathPoint(A)));
					if (Away < Best) { Best = Away; BestAt = A; }
				}
				if (Best <= Half) {
					this.Traced = clamp(max(this.Traced, BestAt), 0, 1);
					this.Deviation = f(this.Deviation + f(Best / max(f(.001), Half)));
					++this.DeviationSamples;
					if (this.Traced >= f(.995)) {
						this.Traced = 1;
						this.Result.Hits = 1;
						this.ScoreSum = clamp(f(f(1.12) - f(f(f(.8) * this.Deviation) / max(1, this.DeviationSamples))), 0, 1);
						this.Finish(true);
					}
				} else {
					this.bDrawing = false;
					this.bStrayed = true;
					if (this.Miss() && D.Mode === 'Corridor') this.Traced = 0;
				}
			}
			IsRingAligned(Index) {
				const R = this.Rings;
				return Index >= 0 && Index < R.length && min(R[Index], f(1 - R[Index])) <= f(f(f(this.D.RingTolerance) * this.Size) * .5);
			}
			StepRings(Dt) {
				const D = this.D, R = this.Rings, S = this.SelectedRing;
				const Turned = f(this.Axis.X * f(D.RingSpeed) * Dt);
				if (S >= 0 && S < R.length && Turned !== 0) {
					const bWas = this.IsRingAligned(S);
					R[S] = f(frac(f(f(R[S] + Turned) + 1)));
					if (S + 1 < R.length) R[S + 1] = f(frac(f(f(R[S + 1] + f(Turned * f(D.RingLink))) + 4)));
					if (!bWas && this.IsRingAligned(S)) this.Emit('Tick', '', 1);
				}
				let bAll = true;
				for (let i = 0; i < R.length; ++i) bAll = bAll && this.IsRingAligned(i);
				this.Aligned = bAll ? f(this.Aligned + Dt) : 0;
				if (this.Aligned < f(.3)) return;
				this.Result.Hits = 1;
				this.ScoreSum = this.TimeLimit > 0 ? clamp(f(f(.4) + f(f(1.2) * f(1 - f(this.Elapsed / this.TimeLimit)))), 0, 1) : 1;
				this.Finish(true);
			}
			OnButton(Button, bPressed) {
				const D = this.D;
				if (!bPressed) return;
				if (D.Mode === 'Rings') {
					const N = this.Rings.length;
					if (Button === Btn.Up) this.SelectedRing = (this.SelectedRing + 1) % N;
					else if (Button === Btn.Down) this.SelectedRing = (this.SelectedRing + N - 1) % N;
					else if (Button === Btn.Primary) this.SelectedRing = (this.SelectedRing + 1) % N;
				} else if (D.Mode === 'Targets' && Button === Btn.Primary) {
					let Nearest = -1, Away = 2;
					for (let i = 0; i < this.Targets.length; ++i) { const A = f(dist(this.Targets[i].Position, this.Cursor)); if (A < Away) { Away = A; Nearest = i; } }
					const Which = Nearest === -1 ? -1 : Band.Find(D.Bands, Away, this.Size);
					if (Which === -1) { this.Miss(); return; }
					this.Targets.splice(Nearest, 1);
					++this.Resolved;
					this.HitBand(D.Bands[Which]);
				}
			}
			OnAutoPlay(Dt) {
				const D = this.D;
				this.PlayClock = f(this.PlayClock + Dt);
				if (D.Mode === 'Rings') {
					// Each ring only disturbs the next, so work outwards.
					const R = this.Rings;
					let First = 0;
					while (First < R.length && min(R[First], f(1 - R[First])) <= f(f(f(D.RingTolerance) * this.Size) * .25)) ++First;
					if (First >= R.length) { this.SetAxis(V(0, 0)); return; }
					if (this.SelectedRing !== First) { this.SetAxis(V(0, 0)); if (this.PlayClock > f(.1)) { this.PlayClock = 0; this.Tap(Btn.Up); } return; }
					const Off = R[First] > .5 ? f(1 - R[First]) : -R[First];
					this.SetAxis(V(clamp(f(Off / f(f(D.RingSpeed) * f(.05))), -1, 1), 0));
				} else if (D.Mode === 'Targets') {
					if (!this.Targets.length) return;
					const To = sub(this.Targets[0].Position, this.Cursor);
					this.SetPointer(add(this.Cursor, mul(norm(To), min(len(To), 2.2 * Dt))));
					if (len(To) < .008) this.Tap(Btn.Primary);
				} else {
					const To = sub(this.GetPathPoint(this.bDrawing ? f(this.Traced + f(.006)) : this.Traced), this.Cursor);
					this.SetPointer(add(this.Cursor, mul(norm(To), min(len(To), .55 * Dt))));
					if (D.bHoldToDraw && len(To) < .02) this.Press(Btn.Primary);
				}
			}
		},
	});
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
