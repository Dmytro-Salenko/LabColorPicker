'use strict';
// Synthetic swatches only. No Adobe/Pantone data required.
const assert = require('node:assert/strict');
const CM = require('../com.dmytrosalenko.labcolorpicker/js/colormath');
const PR = require('../com.dmytrosalenko.labcolorpicker/js/parsers');
const pairs = [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
  [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
  [[50, 2.8361, -74.0200], [50, 0, -82.7485], 3.4412],
  [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0000],
  [[50, 0, 0], [50, -1, 2], 2.3669],
  [[50, 2.5, 0], [50, 0, -2.5], 4.3065]
];
for (const [a,b,expected] of pairs) {
  assert.ok(Math.abs(CM.deltaE2000(a,b)-expected)<0.0001);
  assert.ok(Math.abs(CM.deltaE2000(b,a)-expected)<0.0001);
  assert.equal(CM.deltaE2000(a,a),0);
}
for (const rgb of [[0,0,0],[255,255,255],[240,20,110],[22,178,132]]) {
  assert.deepEqual(CM.labToRgb(...CM.rgbToLab(...rgb)),rgb);
}
const u16 = n => {const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const u32 = n => {const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const f32 = n => {const b=Buffer.alloc(4);b.writeFloatBE(n);return b;};
const str = s => Buffer.from(s+'\0','utf16le').swap16();
const longStr = s => Buffer.concat([u32(s.length+1),str(s)]);
const shortStr = s => Buffer.concat([u16(s.length+1),str(s)]);
const acb = Buffer.concat([Buffer.from('8BCB'),u16(1),u16(1),longStr('Synthetic Book'),longStr(''),longStr(''),longStr(''),u16(1),u16(1),u16(0),u16(7),longStr('Sample A'),Buffer.from('000001'),Buffer.from([128,148,118])]);
const a = PR.parseACB(acb);
assert.equal(a.name,'Synthetic Book');
assert.equal(a.colors[0].name,'Sample A');
assert.ok(Math.abs(a.colors[0].lab[0]-128/2.55)<1e-10);
assert.deepEqual(a.colors[0].lab.slice(1),[20,-10]);
const block = (name,model,values,kind=1) => {
  const b=Buffer.concat([shortStr(name),Buffer.from(model),...values.map(f32),u16(kind)]);
  return Buffer.concat([u16(1),u32(b.length),b]);
};
const ase = Buffer.concat([Buffer.from('ASEF'),u16(1),u16(0),u32(2),block('Lab sample','LAB ',[.5,20,-10]),block('CMYK sample','CMYK',[.1,.2,.3,.4])]);
const s = PR.parseASE(ase,'Synthetic ASE');
assert.equal(s.colors.length,2);
assert.deepEqual(s.colors[0].lab,[50,20,-10]);
assert.ok(s.colors[1].cmyk.every((v,i)=>Math.abs(v-[10,20,30,40][i])<0.0001));
assert.equal(s.approx,true);
assert.throws(()=>PR.parseACB(Buffer.from('invalid')));
assert.throws(()=>PR.parseASE(Buffer.from('invalid')));
console.log('PASS: 6 Delta E reference pairs (both directions), identity, 4 RGB round-trips, synthetic Lab ACB / Lab+CMYK ASE, invalid signatures.');
