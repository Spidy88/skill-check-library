// Several checks played as one, ported from SkillCheckChain.cpp.
(function (SC) {
	'use strict';
	const { f, In } = SC;
	SC.define('SkillCheckChain', {
		Instance: class extends SC.Check {
			constructor(D, params) { super(D, params); this.Current = null; this.Wins = 0; this.Link = 0; this.Gap = 0; }
			GetWinsNeeded() { return Math.max(1, this.D.Rule === 'PassAll' ? this.D.Links.length : this.D.WinsNeeded); }
			GetActive() { return this.Current ? this.Current.GetActive() : this; }
			GetProgress() { return Math.min(1, (this.Wins + (this.Current && this.Current.IsRunning() ? this.Current.GetProgress() : 0) * .999) / this.GetWinsNeeded()); }
			OnBegin() { this.StartLink(); }
			OnButton(b, down) { this.PassDown(this.Current, down ? In.Press : In.Release, b); }
			OnSteer() { this.PassDown(this.Current, In.Axis, 0, this.Axis.X, this.Axis.Y); }
			OnPointer(v) { this.PassDown(this.Current, In.Pointer, 0, v.X, v.Y); }
			OnCharacter(c) { this.PassDown(this.Current, In.Character, 0, c, 0); }
			OnAutoPlay(Dt) { if (this.Current) this.PlayNested(this.Current, Dt); }
			StartLink() {
				const D = this.D;
				this.Current = null;
				if (!D.Links.length) return;
				const next = D.Links[this.Link % D.Links.length];
				const sub = { ...this.Params, Seed: this.Random.RandRange(1, 2147483646), Difficulty: f(SC.clamp(f(f(this.Params.Difficulty) + f(next.ExtraDifficulty) + this.Wins * f(D.DifficultyPerWin)), 0, 1)) };
				this.Current = next.Check !== D ? SC.create(next.Check, sub) : null;
				if (!this.Current) return;
				this.Nest(this.Current);
				// A link passing or failing is a hit or a miss of the chain, which reports it itself.
				this.Current.listeners.push((k, g, s) => { if (k !== 'Passed' && k !== 'Failed' && k !== 'Started') this.Emit(k, g, s); });
				this.Current.Begin();
				if (Math.abs(this.Axis.X) > 1e-4 || Math.abs(this.Axis.Y) > 1e-4) this.OnSteer();
			}
			OnStep(Dt) {
				if (this.Gap > 0) { if ((this.Gap = f(this.Gap - Dt)) <= 0) this.StartLink(); return; }
				if (!this.Current) { this.Finish(false); return; }
				this.Current.StepOnce();
				if (this.Current.Phase !== 'Finished') return;
				const D = this.D, R = this.Current.Result;
				if (R.Outcome === 'Passed') {
					++this.Wins;
					this.Hit(R.Grade, R.Score);
					if (this.Wins >= this.GetWinsNeeded()) { this.Finish(true); return; }
					this.Link = D.bRandomOrder ? this.Random.RandRange(0, D.Links.length - 1) : this.Link + 1;
				} else {
					if (D.Rule === 'InARow') this.Wins = 0;
					if (!this.Miss()) return;
				}
				this.Gap = f(Math.max(Dt, D.GapSeconds));
			}
		},
	});
})(typeof window === 'undefined' ? globalThis.SC : window.SC);
