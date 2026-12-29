// Turns Unreal's export (Saved/Web) into js/data.js. Run after Tools/WebExport.ps1:  node tools/build-data.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), web = path.join(root, '..', 'Saved', 'Web');
const lib = JSON.parse(fs.readFileSync(path.join(web, 'library.json'), 'utf8'));
// Which controls each check needs, from what the built-in player actually pressed.
const uses = {};
for (const file of fs.readdirSync(web).filter(x => /^traces_\d+\.jsonl$/.test(x))) for (const line of fs.readFileSync(path.join(web, file), 'utf8').split('\n')) {
	if (!line) continue;
	const t = JSON.parse(line), id = t.e + '|' + t.v, u = uses[id] = uses[id] || { buttons: new Set(), x: false, y: false };
	if (t.k !== 'auto') continue;
	for (const e of t.in) { if (e[1] === 0) u.buttons.add(e[2]); else if (e[1] === 2) { u.x = u.x || !!e[3]; u.y = u.y || !!e[4]; } }
}
for (const e of lib.entries) {
	const u = uses[e.name + '|'];
	e.buttons = [...u.buttons].sort(); e.steer = (u.x ? 'x' : '') + (u.y ? 'y' : '');
	for (const v of e.variations) {
		v.set = {};
		const own = [...uses[e.name + '|' + v.name].buttons].sort();
		if (own.some(b => !e.buttons.includes(b))) v.buttons = [...new Set([...e.buttons, ...own])].sort();
		for (const k of Object.keys(v.def)) if (JSON.stringify(v.def[k]) !== JSON.stringify(e.def[k])) v.set[k] = v.def[k];
		delete v.def;
	}
}
for (const t of Object.values(lib.types)) for (const p of t) { p.c = (p.c || '').split('|').pop(); if (!p.tip) delete p.tip; }
fs.writeFileSync(path.join(root, 'js', 'data.js'), '// Made by tools/build-data.js from Unreal. Do not edit.\nSC.data = ' + JSON.stringify(lib).replace(/\},\{"name"/g, '},\n{"name"') + ';\n');
console.log(lib.entries.length, 'checks,', lib.entries.reduce((n, e) => n + e.variations.length, 0), 'variations');
for (const e of lib.entries) console.log(e.name, 'buttons', e.buttons.join(''), 'steer', e.steer || '-', e.pointer ? 'pointer' : '', e.typing ? 'typing' : '');
