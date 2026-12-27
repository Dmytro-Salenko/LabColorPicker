/* Color math: Lab (D50, as in Pantone books) <-> sRGB, CIEDE2000 */
(function (root) {
  'use strict';

  // --- sRGB <-> XYZ(D65) <-> XYZ(D50) via Bradford ---
  var D50 = [0.96422, 1.0, 0.82521];

  function srgbToLinear(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function linearToSrgb(c) { c = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.max(0, Math.min(1, c)) * 255); }

  // sRGB(D65) -> XYZ(D50), Bradford-adapted matrix (as in the ICC sRGB profile)
  function rgbToXyzD50(r, g, b) {
    var R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
    return [
      0.4360747 * R + 0.3850649 * G + 0.1430804 * B,
      0.2225045 * R + 0.7168786 * G + 0.0606169 * B,
      0.0139322 * R + 0.0971045 * G + 0.7141733 * B
    ];
  }
  function xyzD50ToRgb(x, y, z) {
    var R = 3.1338561 * x - 1.6168667 * y - 0.4906146 * z;
    var G = -0.9787684 * x + 1.9161415 * y + 0.0334540 * z;
    var B = 0.0719453 * x - 0.2289914 * y + 1.4052427 * z;
    return [linearToSrgb(R), linearToSrgb(G), linearToSrgb(B)];
  }

  var EPS = 216 / 24389, KAPPA = 24389 / 27;
  function xyzToLab(x, y, z) {
    function f(t) { return t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116; }
    var fx = f(x / D50[0]), fy = f(y / D50[1]), fz = f(z / D50[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function labToXyz(L, a, b) {
    var fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    function inv(t) { var t3 = t * t * t; return t3 > EPS ? t3 : (116 * t - 16) / KAPPA; }
    var yr = L > KAPPA * EPS ? Math.pow(fy, 3) : L / KAPPA;
    return [inv(fx) * D50[0], yr * D50[1], inv(fz) * D50[2]];
  }

  function rgbToLab(r, g, b) { var x = rgbToXyzD50(r, g, b); return xyzToLab(x[0], x[1], x[2]); }
  function labToRgb(L, a, b) { var x = labToXyz(L, a, b); return xyzD50ToRgb(x[0], x[1], x[2]); }

  // Rough CMYK -> RGB (fallback only, when Illustrator can't convert)
  function cmykToRgb(c, m, y, k) {
    c /= 100; m /= 100; y /= 100; k /= 100;
    return [255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k)].map(Math.round);
  }

  function hex2(n) { var s = n.toString(16).toUpperCase(); return s.length < 2 ? '0' + s : s; }
  function rgbToHex(rgb) { return '#' + hex2(rgb[0]) + hex2(rgb[1]) + hex2(rgb[2]); }
  function hexToRgb(h) {
    h = String(h).replace(/[^0-9a-f]/gi, '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return null;
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }
  function labToHex(lab) { return rgbToHex(labToRgb(lab[0], lab[1], lab[2])); }

  // --- CIEDE2000 (Sharma, Wu, Dalal 2005) ---
  function deltaE2000(l1, l2) {
    var L1 = l1[0], a1 = l1[1], b1 = l1[2], L2 = l2[0], a2 = l2[1], b2 = l2[2];
    var rad = Math.PI / 180, deg = 180 / Math.PI;
    var C1 = Math.sqrt(a1 * a1 + b1 * b1), C2 = Math.sqrt(a2 * a2 + b2 * b2);
    var Cb = (C1 + C2) / 2, Cb7 = Math.pow(Cb, 7);
    var G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + 6103515625)));
    var a1p = (1 + G) * a1, a2p = (1 + G) * a2;
    var C1p = Math.sqrt(a1p * a1p + b1 * b1), C2p = Math.sqrt(a2p * a2p + b2 * b2);
    function hp(b, ap) { if (b === 0 && ap === 0) return 0; var h = Math.atan2(b, ap) * deg; return h < 0 ? h + 360 : h; }
    var h1p = hp(b1, a1p), h2p = hp(b2, a2p);
    var dLp = L2 - L1, dCp = C2p - C1p, dhp;
    if (C1p * C2p === 0) dhp = 0;
    else if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
    else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
    else dhp = h2p - h1p + 360;
    var dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp * rad / 2);
    var Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2, hbp;
    if (C1p * C2p === 0) hbp = h1p + h2p;
    else if (Math.abs(h1p - h2p) <= 180) hbp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hbp = (h1p + h2p + 360) / 2;
    else hbp = (h1p + h2p - 360) / 2;
    var T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad)
      + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.20 * Math.cos((4 * hbp - 63) * rad);
    var dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
    var Cbp7 = Math.pow(Cbp, 7);
    var Rc = 2 * Math.sqrt(Cbp7 / (Cbp7 + 6103515625));
    var Lm = (Lbp - 50) * (Lbp - 50);
    var Sl = 1 + 0.015 * Lm / Math.sqrt(20 + Lm), Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
    var Rt = -Math.sin(2 * dTheta * rad) * Rc;
    var x = dLp / Sl, y = dCp / Sc, z = dHp / Sh;
    return Math.sqrt(x * x + y * y + z * z + Rt * y * z);
  }

  // ΔE indicator
  function deRating(de) {
    if (de < 1) return { cls: 'de-perfect', text: 'indistinguishable' };
    if (de < 2) return { cls: 'de-good', text: 'very close' };
    if (de < 5) return { cls: 'de-ok', text: 'visible side by side' };
    return { cls: 'de-bad', text: 'different color' };
  }

  var api = {
    rgbToLab: rgbToLab, labToRgb: labToRgb, cmykToRgb: cmykToRgb,
    rgbToHex: rgbToHex, hexToRgb: hexToRgb, labToHex: labToHex,
    deltaE2000: deltaE2000, deRating: deRating
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ColorMath = api;
})(this);
