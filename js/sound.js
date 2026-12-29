// The built-in tones, ported from SkillCheckTone.cpp. No sound files.
(function (SC) {
	'use strict';
	const { lerp, clamp } = SC, cache = new Map();
	let audio = null;
	function notes(kind, s) {
		switch (kind) {
		case 'Started': return [[0, 440, .09, .35]];
		case 'Hit': return [[0, lerp(520, 784, s), .16, .6], [.045, lerp(660, 1175, s), .2, .5]];
		case 'Miss': return [[0, 175, .2, .7], [.01, 131, .24, .6]];
		case 'Tick': return [[0, lerp(500, 1100, s), .035, lerp(.12, .7, s)]];
		case 'Warning': return [[0, 330, .07, .5], [.09, 330, .07, .5]];
		case 'Passed': return [[0, 523, .3, .5], [.09, 659, .3, .5], [.18, 784, .5, .55], [.27, 1047, .6, .45]];
		case 'Failed': return [[0, 294, .25, .55], [.14, 233, .3, .55], [.28, 175, .5, .55]];
		}
		return [];
	}
	function make(kind, strength) {
		const list = notes(kind, strength), rate = audio.sampleRate;
		const buffer = audio.createBuffer(1, Math.ceil(Math.max(...list.map(n => n[0] + n[2])) * rate), rate), mix = buffer.getChannelData(0);
		for (const [at, hz, length, loud] of list) {
			const first = Math.floor(at * rate), count = Math.floor(length * rate);
			for (let i = 0; i < count && first + i < mix.length; ++i) {
				const t = i / rate, left = 1 - i / count, attack = Math.min(1, t / .004), p = t * hz * Math.PI * 2;
				// A soft mallet: the overtones die first.
				mix[first + i] += attack * left * left * loud * (.72 * Math.sin(p) + .2 * left * Math.sin(p * 2) + .08 * left * left * Math.sin(p * 4)) * .6;
			}
		}
		return buffer;
	}
	SC.sound = {
		volume: .5,
		/** Browsers only allow sound after a click or key press. Call this from one. */
		wake() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume().catch(() => {}); } catch (e) { audio = null; } },
		play(kind, strength) {
			if (!audio || this.volume <= 0) return;
			const s = Math.round(clamp(strength, 0, 1) * 20) / 20, key = kind + s;
			if (!cache.has(key)) cache.set(key, make(kind, s));
			const source = audio.createBufferSource(), gain = audio.createGain();
			source.buffer = cache.get(key); gain.gain.value = this.volume;
			source.connect(gain).connect(audio.destination); source.start();
		},
	};
})(window.SC);
