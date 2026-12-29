// The rules engine, ported from SkillCheckInstance.cpp. It advances in fixed steps of 1/240 s from a seed, so the same
// inputs always give the same result, here and in Unreal. Names match the C++ ones on purpose.
(function (root) {
	'use strict';
	const SC = root.SC = root.SC || {};
	/** Unreal keeps most numbers as 32-bit floats. Rounding the same way keeps long sums identical. */
	const f = SC.f = Math.fround;
	const TWO_PI = Math.PI * 2;
	SC.STEP = f(1 / 240);

	// ---- numbers
	SC.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
	SC.lerp = (a, b, t) => a + (b - a) * t;
	SC.round = v => Math.floor(v + .5);
	SC.sign = v => v > 0 ? 1 : v < 0 ? -1 : 0;
	/** FMath::Fmod keeps the sign of the first number, like %. */
	SC.fmod = (a, b) => a % b;
	SC.frac = v => v - Math.floor(v);
	SC.nearly = (a, b, tolerance = 1e-8) => Math.abs(a - b) <= tolerance;
	/** FMath::FInterpTo and FInterpConstantTo. */
	SC.interpTo = (now, goal, dt, speed) => { if (speed <= 0) return goal; const d = goal - now; return d * d < 1e-8 ? goal : now + d * SC.clamp(dt * speed, 0, 1); };
	SC.interpConstantTo = (now, goal, dt, speed) => { const d = goal - now; if (d * d < 1e-8) return goal; const s = speed * dt; return now + SC.clamp(d, -s, s); };
	SC.smoothStep = (a, b, x) => { if (x < a) return 0; if (x >= b) return 1; const t = (x - a) / (b - a); return t * t * (3 - 2 * t); };

	// ---- 2D points: plain { X, Y }, never changed in place by these helpers
	const V = SC.V = (X = 0, Y = X) => ({ X, Y });
	SC.add = (a, b) => V(a.X + b.X, a.Y + b.Y);
	SC.sub = (a, b) => V(a.X - b.X, a.Y - b.Y);
	SC.mul = (a, s) => V(a.X * s, a.Y * s);
	SC.mulv = (a, b) => V(a.X * b.X, a.Y * b.Y);
	SC.dot = (a, b) => a.X * b.X + a.Y * b.Y;
	SC.cross = (a, b) => a.X * b.Y - a.Y * b.X;
	SC.len = a => Math.sqrt(a.X * a.X + a.Y * a.Y);
	SC.len2 = a => a.X * a.X + a.Y * a.Y;
	SC.dist = (a, b) => Math.sqrt((a.X - b.X) ** 2 + (a.Y - b.Y) ** 2);
	SC.lerpv = (a, b, t) => V(a.X + (b.X - a.X) * t, a.Y + (b.Y - a.Y) * t);
	/** GetSafeNormal. */
	SC.norm = a => { const l = a.X * a.X + a.Y * a.Y; if (l === 1) return V(a.X, a.Y); if (l < 1e-8) return V(0, 0); const s = 1 / Math.sqrt(l); return V(a.X * s, a.Y * s); };
	SC.eqv = (a, b) => a.X === b.X && a.Y === b.Y;

	/** FRandomStream, bit for bit. */
	SC.Random = class {
		constructor(seed) { this.seed = seed >>> 0; }
		FRand() { this.seed = (Math.imul(this.seed, 196314165) + 907633515) >>> 0; return (this.seed >>> 9) / 8388608; }
		/** Whole number from a to b, both included. */
		RandRange(a, b) { const n = b - a + 1; return a + (n > 0 ? Math.trunc(f(this.FRand() * f(n))) : 0); }
		FRandRange(a, b) { return a + (b - a) * this.FRand(); }
		RandHelper(n) { return n > 0 ? Math.trunc(f(this.FRand() * f(n))) : 0; }
		RandBool() { return this.RandHelper(2) === 1; }
	};

	// ---- names shared with Unreal
	const Btn = SC.Btn = { Primary: 0, Secondary: 1, Up: 2, Right: 3, Down: 4, Left: 5, Count: 6 };
	const In = SC.In = { Press: 0, Release: 1, Axis: 2, Pointer: 3, Cancel: 4, Character: 5 };

	// ---- accuracy bands: { Grade, Size, Score }
	SC.Band = {
		Find(Bands, Distance, Scale = 1, Reach = 0) {
			let best = -1;
			for (let i = 0; i < Bands.length; ++i) if (f(Distance) <= f(f(f(f(Bands[i].Size) * f(Scale)) * .5) + f(Reach)) && (best < 0 || Bands[i].Size < Bands[best].Size)) best = i;
			return best;
		},
		Largest(Bands) { let out = 0; for (const b of Bands) out = Math.max(out, b.Size); return out; },
		SmallestIndex(Bands) { let best = -1; for (let i = 0; i < Bands.length; ++i) if (best < 0 || Bands[i].Size < Bands[best].Size) best = i; return best; },
	};
	const DefaultBands = [{ Grade: 'Perfect', Size: 0, Score: .92 }, { Grade: 'Good', Size: 0, Score: .5 }, { Grade: 'Rough', Size: 0, Score: 0 }];

	const lerpf = (a, b, t) => f(a + f(t * f(b - a)));
	const dial = (d, easy, hard) => { d = SC.clamp(f(d), 0, 1); return d < .5 ? lerpf(f(easy), 1, f(d * 2)) : lerpf(1, f(hard), f(f(d * 2) - 1)); };
	SC.speedAt = (range, d) => dial(d, range.SpeedAtEasiest, range.SpeedAtHardest);
	SC.sizeAt = (range, d) => dial(d, range.SizeAtEasiest, range.SizeAtHardest);

	/**
	 * Kinds of check, by C++ class name without the U. A kind is { Instance, usesPointer?(D), usesTyping?(D), usesLuck?(D), getBands?(D) }.
	 * D is the settings object from Unreal: { $: 'SkillCheckTiming', MarkerSpeed: 1, ... } with every property under its C++ name.
	 */
	SC.kinds = {};
	SC.define = (name, kind) => { SC.kinds[name] = kind; };
	SC.usesPointer = D => { const k = SC.kinds[D.$]; return !!(k && k.usesPointer && k.usesPointer(D)); };
	SC.usesTyping = D => { const k = SC.kinds[D.$]; return !!(k && k.usesTyping && k.usesTyping(D)); };
	SC.usesLuck = D => { const k = SC.kinds[D.$]; return !!(k && k.usesLuck && k.usesLuck(D)); };
	SC.getBands = D => { const k = SC.kinds[D.$]; return k && k.getBands ? k.getBands(D) : DefaultBands; };

	SC.defaultParams = () => ({ Difficulty: .5, Seed: 0, Modifiers: { SpeedScale: 1, SizeScale: 1, TimeScale: 1, ExtraMisses: 0, RollBonus: 0 }, Accessibility: { GameSpeed: 1, TargetSize: 1, bHoldInsteadOfMash: false, bNoTimeLimits: false, bAutoPass: false } });
	const fill = (base, over) => { const out = { ...base }; for (const k in over || {}) out[k] = over[k] && typeof over[k] === 'object' ? fill(base[k] || {}, over[k]) : over[k]; return out; };

	SC.create = (D, params) => {
		const kind = D && SC.kinds[D.$];
		if (!kind) return null;
		const c = new kind.Instance(D, fill(SC.defaultParams(), params));
		if (!c.Params.Seed) c.Params.Seed = 1 + Math.floor(Math.random() * 2147483645);
		return c;
	};

	/** One attempt. Phases: Idle, LeadIn, Running, Finished. */
	SC.Check = class {
		constructor(D, params) {
			this.D = D;
			this.Params = params;
			this.Phase = 'Idle';
			this.Result = { Outcome: 'None', Score: 0, Grade: '', Hits: 0, Misses: 0, Seconds: 0 };
			this.Elapsed = this.LeadInLeft = this.TimeLimit = this.MissesAllowed = 0;
			this.Axis = V(0, 0);
			this.Speed = this.Size = 1;
			this.ScoreSum = 0;
			this.bAutoPlay = false;
			this.Inputs = [];
			this.Held = [false, false, false, false, false, false];
			this.StepIndex = 0;
			this.Accumulator = 0;
			this.Router = null;
			/** Called with (kind, grade, strength): Started, Hit, Miss, Tick, Warning, Passed, Failed. */
			this.listeners = [];
			this.finished = [];
		}

		// ---- running it
		Begin() {
			if (this.Phase !== 'Idle') return;
			const D = this.D, M = this.Params.Modifiers, A = this.Params.Accessibility;
			this.Random = new SC.Random(this.Params.Seed);
			this.Speed = f(Math.max(.01, f(SC.speedAt(D.DifficultyRange, this.Params.Difficulty) * f(M.SpeedScale))));
			this.Size = f(Math.max(.01, f(f(SC.sizeAt(D.DifficultyRange, this.Params.Difficulty) * f(M.SizeScale)) * f(A.TargetSize))));
			this.TimeLimit = A.bNoTimeLimits ? 0 : f(f(D.TimeLimit) * f(M.TimeScale));
			this.MissesAllowed = Math.max(0, D.MissesAllowed + M.ExtraMisses);
			this.LeadInLeft = f(D.LeadIn);
			this.Phase = 'LeadIn';
			this.OnBegin();
		}
		Advance(seconds) {
			this.Accumulator += Math.min(seconds, .25) * Math.max(.05, this.Params.Accessibility.GameSpeed);
			while (this.Accumulator >= SC.STEP && this.Phase !== 'Finished') { this.Accumulator -= SC.STEP; this.StepOnce(); }
		}
		StepOnce() {
			if (this.Phase === 'LeadIn') {
				this.LeadInLeft = f(this.LeadInLeft - SC.STEP);
				if (this.LeadInLeft <= 0) {
					this.LeadInLeft = 0;
					this.Phase = 'Running';
					this.Emit('Started');
					if (this.Params.Accessibility.bAutoPass) { this.ScoreSum = 1; this.Result.Hits = 1; this.Finish(true); }
				}
			} else if (this.IsRunning()) {
				if (this.bAutoPlay) this.OnAutoPlay(SC.STEP);
				if (this.IsRunning()) {
					this.Elapsed = f(this.Elapsed + SC.STEP);
					if (this.TimeLimit > 0 && this.Elapsed >= this.TimeLimit) this.OnTimeUp();
					else this.OnStep(SC.STEP);
				}
			}
			++this.StepIndex;
		}

		// ---- input
		Press(b) { this.Send(In.Press, b, 0, 0); }
		Release(b) { this.Send(In.Release, b, 0, 0); }
		/** Steering, -1 to 1. X is right, Y is up. */
		SetAxis(v) { this.Send(In.Axis, 0, v.X, v.Y); }
		/** Cursor in the play area, 0 to 1 from the top left. */
		SetPointer(v) { this.Send(In.Pointer, 0, v.X, v.Y); }
		TypeCharacter(text) { for (const c of text) this.Send(In.Character, 0, c.toUpperCase().charCodeAt(0), 0); }
		Cancel() { this.Send(In.Cancel, 0, 0, 0); }
		Send(type, button, x, y) { if (this.Router) this.Router.Send(type, button, x, y); else this.ApplyInput([this.StepIndex, type, button, f(x), f(y)]); }
		/** Event: [step, type, button, x, y]. */
		ApplyInput(e) {
			if (this.Phase === 'Idle' || this.Phase === 'Finished') return;
			const [step, type, button] = e, down = type === In.Press;
			let x = f(e[3] || 0), y = f(e[4] || 0);
			switch (type) {
			case In.Press: case In.Release:
				if (this.Held[button] === down) return;
				this.Inputs.push([step, type, button]);
				this.Held[button] = down;
				if (this.IsRunning()) this.OnButton(button, down);
				break;
			case In.Axis:
				x = SC.clamp(x, -1, 1); y = SC.clamp(y, -1, 1);
				if (this.Axis.X === x && this.Axis.Y === y) return;
				this.Inputs.push([step, type, 0, x, y]);
				this.Axis = V(x, y);
				this.OnSteer();
				break;
			case In.Pointer: {
				x = SC.clamp(x, 0, 1); y = SC.clamp(y, 0, 1);
				const last = this.Inputs[this.Inputs.length - 1], now = [step, type, 0, x, y];
				if (last && last[1] === In.Pointer && last[0] === step) this.Inputs[this.Inputs.length - 1] = now; else this.Inputs.push(now);
				this.OnPointer(V(x, y));
				break;
			}
			case In.Character:
				if (x < 1 || x > 65535) return;
				this.Inputs.push([step, type, 0, x, 0]);
				if (this.IsRunning()) this.OnCharacter(Math.trunc(x));
				break;
			case In.Cancel:
				this.Inputs.push([step, type, 0]);
				this.Close('Cancelled');
			}
		}

		// ---- reading it
		SetAutoPlay(on) { this.bAutoPlay = on; }
		GetActive() { return this; }
		GetProgress() { return 0; }
		GetTimeLeft() { return this.TimeLimit > 0 ? Math.max(0, this.TimeLimit - this.Elapsed) : -1; }
		GetMissesLeft() { return Math.max(0, this.MissesAllowed - this.Result.Misses); }
		IsHeld(b) { return this.Held[b]; }
		IsRunning() { return this.Phase === 'Running'; }

		// ---- for each kind to fill in
		/** Lay it out. Runs before the lead-in, so the player can see it. */
		OnBegin() {}
		OnStep(Dt) {}
		OnButton(Button, bPressed) {}
		OnSteer() {}
		OnPointer(Value) {}
		/** Code of an upper-case letter, digit or space. */
		OnCharacter(Code) {}
		OnTimeUp() { this.Finish(false); }
		/** Play well for one step. */
		OnAutoPlay(Dt) {}

		// ---- for kinds to call
		Hit(Grade, Score, Strength = 1) {
			++this.Result.Hits;
			this.ScoreSum = f(this.ScoreSum + f(Score));
			this.Emit('Hit', Grade, Strength);
		}
		HitBand(Band) { this.Hit(Band.Grade, Band.Score, Band.Score); }
		/** Counts a mistake. Returns true if play goes on. */
		Miss() {
			if (!this.IsRunning()) return false;
			++this.Result.Misses;
			this.Emit('Miss');
			if (this.Result.Misses <= this.MissesAllowed) return true;
			this.Finish(false);
			return false;
		}
		Finish(bPassed) { if (this.IsRunning()) this.Close(bPassed ? 'Passed' : 'Failed'); }
		FinishByTime() {
			if (!this.IsRunning()) return;
			const R = this.Result;
			R.Hits = Math.max(1, R.Hits);
			this.ScoreSum = f((this.TimeLimit > 0 ? SC.clamp(.4 + 1.2 * (1 - this.Elapsed / this.TimeLimit), 0, 1) : 1) * (R.Hits + R.Misses));
			this.Finish(true);
		}
		Close(Outcome) {
			const R = this.Result;
			this.Phase = 'Finished';
			R.Outcome = Outcome;
			R.Seconds = this.Elapsed;
			R.Score = f(SC.clamp(this.ScoreSum / Math.max(1, R.Hits + R.Misses), 0, 1));
			if (Outcome === 'Passed') {
				let best = null, lowest = null;
				for (const b of SC.getBands(this.D)) {
					if (!lowest || b.Score < lowest.Score) lowest = b;
					if (f(b.Score) <= f(R.Score + f(.02)) && (!best || b.Score > best.Score)) best = b;
				}
				best = best || lowest;
				if (best) R.Grade = best.Grade;
			}
			if (Outcome !== 'Cancelled') this.Emit(Outcome, R.Grade);
			for (const g of this.finished) g(R);
		}
		Emit(Kind, Grade = '', Strength = 1) { for (const g of this.listeners) g(Kind, Grade, Strength); }
		Tap(b) { this.Press(b); this.Release(b); }

		// ---- chains
		Nest(child) { child.Router = this; }
		PassDown(child, type, button, x, y) { if (child) child.ApplyInput([child.StepIndex, type, button, f(x || 0), f(y || 0)]); }
		PlayNested(child, Dt) { if (child.IsRunning()) child.OnAutoPlay(Dt); }
		MakeRecord() { return { D: this.D, Params: this.Params, Result: { ...this.Result }, Inputs: this.Inputs, Steps: this.StepIndex }; }
	};

	/** Repeats a recorded attempt and returns the finished check. eachStep is optional. */
	SC.replay = (D, params, inputs, steps, eachStep) => {
		const c = SC.create(D, params);
		c.Begin();
		let next = 0;
		for (let step = 0; step <= steps && c.Phase !== 'Finished'; ++step) {
			while (next < inputs.length && inputs[next][0] <= step) c.ApplyInput(inputs[next++]);
			if (c.Phase !== 'Finished') c.StepOnce();
			if (eachStep) eachStep(step, c);
		}
		return c;
	};
})(typeof window === 'undefined' ? globalThis : window);
