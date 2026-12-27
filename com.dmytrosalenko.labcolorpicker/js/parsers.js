/* Color library parsers: Adobe Color Book (.acb) and Adobe Swatch Exchange (.ase)
   Result: { name, colors: [{ name, lab:[L,a,b], spot:true }] } */
(function (root) {
  'use strict';
  var CM = root.ColorMath || (typeof require !== 'undefined' ? require('./colormath.js') : null);

  function Reader(bytes) { this.b = bytes; this.p = 0; }
  Reader.prototype.u8 = function () { return this.b[this.p++]; };
  Reader.prototype.u16 = function () { var v = (this.b[this.p] << 8) | this.b[this.p + 1]; this.p += 2; return v; };
  Reader.prototype.u32 = function () { var v = ((this.b[this.p] << 24) >>> 0) + (this.b[this.p + 1] << 16) + (this.b[this.p + 2] << 8) + this.b[this.p + 3]; this.p += 4; return v; };
  Reader.prototype.f32 = function () { var dv = new DataView(this.b.buffer, this.b.byteOffset + this.p, 4); this.p += 4; return dv.getFloat32(0, false); };
  Reader.prototype.ascii = function (n) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(this.b[this.p++]); return s; };
  Reader.prototype.utf16 = function (n) { var s = ''; for (var i = 0; i < n; i++) { var c = this.u16(); if (c) s += String.fromCharCode(c); } return s; };

  // "$$$/colorbook/PantoneSolidCoated/title=PANTONE+ Solid Coated" -> "PANTONE+ Solid Coated"
  function cleanStr(s) {
    if (s.indexOf('$$$/') === 0) { var i = s.indexOf('='); s = i >= 0 ? s.substr(i + 1) : ''; }
    return s.replace(/\^R/g, '®').replace(/\^C/g, '©');
  }

  function parseACB(bytes) {
    var r = new Reader(bytes);
    if (r.ascii(4) !== '8BCB') throw new Error('Not an Adobe Color Book (.acb) file');
    r.u16(); r.u16(); // version, book id
    var title = cleanStr(r.utf16(r.u32()));
    var prefix = cleanStr(r.utf16(r.u32()));
    var postfix = cleanStr(r.utf16(r.u32()));
    r.utf16(r.u32()); // description
    var count = r.u16(); r.u16(); r.u16(); // count, page size, page selector offset
    var space = r.u16(); // 0 RGB, 2 CMYK, 7 Lab
    var colors = [];
    for (var i = 0; i < count; i++) {
      var nm = cleanStr(r.utf16(r.u32()));
      r.ascii(6); // color code
      var lab;
      if (space === 7) {
        var L = r.u8() / 2.55, A = r.u8() - 128, B = r.u8() - 128;
        lab = [L, A, B];
      } else if (space === 2) {
        var c = (255 - r.u8()) / 2.55, m = (255 - r.u8()) / 2.55, y = (255 - r.u8()) / 2.55, k = (255 - r.u8()) / 2.55;
        var rgb = CM.cmykToRgb(c, m, y, k); lab = CM.rgbToLab(rgb[0], rgb[1], rgb[2]);
        var cmyk = [c, m, y, k];
      } else {
        lab = CM.rgbToLab(r.u8(), r.u8(), r.u8());
      }
      if (!nm.replace(/\s/g, '')) continue; // empty placeholder slots
      var col = { name: (prefix + nm + postfix).replace(/\s+/g, ' ').trim(), lab: lab, spot: true };
      if (cmyk) col.cmyk = cmyk;
      colors.push(col);
    }
    return { name: title || 'Color Book', colors: colors, approx: space !== 7 };
  }

  function parseASE(bytes, fallbackName) {
    var r = new Reader(bytes);
    if (r.ascii(4) !== 'ASEF') throw new Error('Not an Adobe Swatch Exchange (.ase) file');
    r.u16(); r.u16();
    var blocks = r.u32(), colors = [], groupName = '', approx = false;
    for (var i = 0; i < blocks && r.p < bytes.length; i++) {
      var type = r.u16(), len = r.u32(), end = r.p + len;
      if (type === 0xC001) {
        var gl = r.u16(); var g = r.utf16(gl); if (!groupName && g) groupName = g;
      } else if (type === 0x0001) {
        var nl = r.u16(), nm = r.utf16(nl), model = r.ascii(4), lab;
        if (model === 'LAB ') { lab = [r.f32() * 100, r.f32(), r.f32()]; }
        else if (model === 'RGB ') { lab = CM.rgbToLab(Math.round(r.f32() * 255), Math.round(r.f32() * 255), Math.round(r.f32() * 255)); approx = true; }
        else if (model === 'CMYK') { var cm = [r.f32() * 100, r.f32() * 100, r.f32() * 100, r.f32() * 100]; var rgb = CM.cmykToRgb(cm[0], cm[1], cm[2], cm[3]); lab = CM.rgbToLab(rgb[0], rgb[1], rgb[2]); approx = true; }
        else if (model === 'Gray') { var v = Math.round(r.f32() * 255); lab = CM.rgbToLab(v, v, v); approx = true; }
        var kind = r.p + 2 <= end ? r.u16() : 2; // 0 global, 1 spot, 2 normal
        if (lab) { var o = { name: nm || ('Color ' + (colors.length + 1)), lab: lab, spot: kind === 1 }; if (cm) o.cmyk = cm; colors.push(o); }
        cm = null;
      }
      r.p = end;
    }
    return { name: groupName || fallbackName || 'Swatches', colors: colors, approx: approx };
  }

  function base64ToBytes(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  var api = { parseACB: parseACB, parseASE: parseASE, base64ToBytes: base64ToBytes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SwatchParsers = api;
})(this);
