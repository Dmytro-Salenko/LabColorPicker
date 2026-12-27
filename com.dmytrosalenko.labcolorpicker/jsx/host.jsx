/* LabColorPicker — ExtendScript (Illustrator). ES3. */

function pp_json(v) {
    var t = typeof v, i, out;
    if (v === null || v === undefined) return 'null';
    if (t === 'number') return isFinite(v) ? String(Math.round(v * 10000) / 10000) : 'null';
    if (t === 'boolean') return v ? 'true' : 'false';
    if (t === 'string') {
        return '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
            .replace(/[\u0000-\u001f]/g, '') + '"';
    }
    if (v instanceof Array) {
        out = [];
        for (i = 0; i < v.length; i++) out.push(pp_json(v[i]));
        return '[' + out.join(',') + ']';
    }
    out = [];
    for (i in v) if (v.hasOwnProperty(i)) out.push(pp_json(String(i)) + ':' + pp_json(v[i]));
    return '{' + out.join(',') + '}';
}

function pp_conv(space, arr) {
    try {
        var r = app.convertSampleColor(space, arr, ImageColorSpace.LAB, ColorConvertPurpose.defaultpurpose);
        return [r[0], r[1], r[2]];
    } catch (e) { return null; }
}

/* Any Illustrator color -> {lab, model, values, label} */
function pp_colorInfo(c) {
    if (!c) return null;
    var tn = c.typename, t, k, v;
    if (tn === 'RGBColor') {
        v = [c.red, c.green, c.blue];
        return { model: 'RGB', values: v, lab: pp_conv(ImageColorSpace.RGB, v) };
    }
    if (tn === 'CMYKColor') {
        v = [c.cyan, c.magenta, c.yellow, c.black];
        return { model: 'CMYK', values: v, lab: pp_conv(ImageColorSpace.CMYK, v) };
    }
    if (tn === 'GrayColor') {
        v = [0, 0, 0, c.gray];
        return { model: 'Gray', values: [c.gray], lab: pp_conv(ImageColorSpace.CMYK, v) };
    }
    if (tn === 'LabColor') {
        return { model: 'Lab', values: [c.l, c.a, c.b], lab: [c.l, c.a, c.b] };
    }
    if (tn === 'SpotColor') {
        var sp = c.spot; t = c.tint / 100; k = sp.spotKind;
        var ic = sp.getInternalColor(), lab = null;
        if (k === SpotColorKind.SPOTLAB) {
            lab = [100 - (100 - ic[0]) * t, ic[1] * t, ic[2] * t];
        } else if (k === SpotColorKind.SPOTCMYK) {
            lab = pp_conv(ImageColorSpace.CMYK, [ic[0] * t, ic[1] * t, ic[2] * t, ic[3] * t]);
        } else if (k === SpotColorKind.SPOTRGB) {
            lab = pp_conv(ImageColorSpace.RGB, [255 - (255 - ic[0]) * t, 255 - (255 - ic[1]) * t, 255 - (255 - ic[2]) * t]);
        }
        if (sp.name === '[Registration]') return null;
        return { model: 'Spot', values: [c.tint], label: sp.name, lab: lab };
    }
    if (tn === 'GradientColor') {
        try { return pp_colorInfo(c.gradient.gradientStops[0].color); } catch (e) { return null; }
    }
    return null; // NoColor, PatternColor
}

function pp_itemFill(it, depth) {
    if (!it || depth > 6) return null;
    try {
        switch (it.typename) {
            case 'PathItem': return it.filled ? it.fillColor : (it.stroked ? it.strokeColor : null);
            case 'CompoundPathItem': return it.pathItems.length ? pp_itemFill(it.pathItems[0], depth + 1) : null;
            case 'GroupItem': return it.pageItems.length ? pp_itemFill(it.pageItems[0], depth + 1) : null;
            case 'TextFrame': return it.textRange.characterAttributes.fillColor;
            case 'TextRange': return it.characterAttributes.fillColor;
        }
    } catch (e) { }
    return null;
}

/* Current color: selected object / selected text / default fill (after the Eyedropper tool, I) */
function pp_getColor() {
    try {
        if (!app.documents.length) return pp_json({ ok: false, reason: 'nodoc' });
        var d = app.activeDocument, sel = d.selection, c = null, src = 'default';
        if (sel) {
            if (sel.typename === 'TextRange') { c = pp_itemFill(sel, 0); src = 'text'; }
            else if (sel.length) { c = pp_itemFill(sel[0], 0); src = 'selection'; }
        }
        if (!c) { c = d.defaultFillColor; src = 'default'; }
        var info = pp_colorInfo(c);
        if (!info || !info.lab) return pp_json({ ok: false, reason: 'nocolor', src: src });
        info.ok = true; info.src = src; info.docMode = (d.documentColorSpace === DocumentColorSpace.CMYK) ? 'CMYK' : 'RGB';
        return pp_json(info);
    } catch (e) {
        return pp_json({ ok: false, reason: 'error', msg: String(e) });
    }
}

/* Batch CMYK -> Lab through Illustrator's color profile. arg: "c,m,y,k;c,m,y,k;..." */
function pp_cmykBatch(s) {
    var parts = s.split(';'), out = [];
    for (var i = 0; i < parts.length; i++) {
        var p = parts[i].split(',');
        var lab = pp_conv(ImageColorSpace.CMYK, [+p[0], +p[1], +p[2], +p[3]]);
        out.push(lab ? [Math.round(lab[0] * 100) / 100, Math.round(lab[1] * 100) / 100, Math.round(lab[2] * 100) / 100] : null);
    }
    return pp_json(out);
}

/* Find installed .acb/.ase books: Illustrator (this and other versions), Photoshop,
   InDesign, Bridge, and Illustrator user swatches. Mac and Windows.
   On Mac the presets folder is called "Presets.localized". */
function pp_scanBooks() {
    var found = [], seenPath = {}, seenName = {};
    function add(f, n) {
        var key = n.toLowerCase() + '|' + f.length;
        if (seenPath[f.fsName] || seenName[key]) return;   // same book in several apps: list once
        seenPath[f.fsName] = 1; seenName[key] = 1;
        found.push({ path: f.fsName, file: n, size: f.length });
    }
    // allAse: take .ase anywhere (user swatches); otherwise only from Color Books folders
    function walk(folder, depth, allAse) {
        if (!folder || !folder.exists || depth > 5) return;
        var g; try { g = folder.getFiles(); } catch (e) { return; }
        if (!g) return;
        for (var i = 0; i < g.length; i++) {
            var n = decodeURI(g[i].name);
            if (g[i] instanceof Folder) {
                if (/\.(app|framework|bundle|plugin)$/i.test(n)) continue;
                walk(g[i], depth + 1, allAse);
                continue;
            }
            if (/\.acb$/i.test(n)) add(g[i], n);
            else if (/\.ase$/i.test(n) && (allAse || /color ?books|swatch libraries|colorbooks/i.test(decodeURI(g[i].parent.name)))) add(g[i], n);
        }
    }
    function presetsOf(appFolder) {
        var out = [], names = ['Presets.localized', 'Presets'];
        for (var k = 0; k < names.length; k++) {
            var p = Folder(appFolder.fsName + '/' + names[k]);
            if (p.exists) out.push(p);
        }
        return out;
    }
    function scanApp(appFolder) {
        var ps = presetsOf(appFolder);
        for (var k = 0; k < ps.length; k++) walk(ps[k], 0, false);
    }

    // 1) this Illustrator: walk up from app.path to the presets folder
    try {
        var f = Folder(app.path);
        for (var up = 0; up < 4 && f; up++) {
            if (presetsOf(f).length) { scanApp(f); break; }
            f = f.parent;
        }
    } catch (e) { }

    // 2) other Adobe apps
    var roots = [];
    if ($.os.indexOf('Mac') >= 0) roots.push(Folder('/Applications'));
    else {
        try { roots.push(Folder(Folder.commonFiles.parent.fsName + '/Adobe')); } catch (e) { }
        roots.push(Folder('C:/Program Files/Adobe'));
    }
    var pat = /^Adobe (Illustrator|Photoshop|InDesign|Bridge)/i;
    for (var r = 0; r < roots.length; r++) {
        if (!roots[r].exists) continue;
        var apps = roots[r].getFiles('Adobe*');
        apps.sort(function (x, y) { return x.name < y.name ? 1 : -1; }); // newest first
        for (var a = 0; a < apps.length; a++) {
            if (apps[a] instanceof Folder && pat.test(decodeURI(apps[a].name))) scanApp(apps[a]);
        }
    }

    // 3) Illustrator user swatches
    try {
        var ud = Folder(Folder.userData + '/Adobe');
        if (ud.exists) {
            var st = ud.getFiles('Adobe Illustrator*');
            for (var s = 0; s < st.length; s++) walk(st[s], 1, true);
        }
    } catch (e) { }
    return pp_json(found);
}

function pp_swatchList(doc) {
    var out = [];
    for (var i = 0; i < doc.swatches.length; i++) {
        var sw = doc.swatches[i], info = null;
        try { info = pp_colorInfo(sw.color); } catch (e) { }
        if (!info || !info.lab) continue;
        if (/^\[(None|Registration)\]$/.test(sw.name)) continue;
        out.push({ name: sw.name, lab: info.lab, spot: sw.color.typename === 'SpotColor' });
    }
    return out;
}

function pp_docSwatches() {
    if (!app.documents.length) return pp_json({ ok: false, reason: 'nodoc' });
    return pp_json({ ok: true, name: app.activeDocument.name, colors: pp_swatchList(app.activeDocument) });
}

/* .ai swatch library: open, read, close without saving */
function pp_readAiLibrary(path) {
    var f = File(path);
    if (!f.exists) return pp_json({ ok: false, msg: 'File not found' });
    var prev = app.documents.length ? app.activeDocument : null;
    var oldUI = app.userInteractionLevel;
    app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
    var doc = null, res;
    try {
        doc = app.open(f);
        res = { ok: true, name: decodeURI(f.name).replace(/\.ai$/i, ''), colors: pp_swatchList(doc) };
    } catch (e) { res = { ok: false, msg: String(e) }; }
    try { if (doc) doc.close(SaveOptions.DONOTSAVECHANGES); } catch (e2) { }
    app.userInteractionLevel = oldUI;
    try { if (prev) prev.activate(); } catch (e3) { }
    return pp_json(res);
}

function pp_openDialog() {
    var filter = ($.os.indexOf('Win') >= 0)
        ? 'Color books:*.acb;*.ase;*.ai,All files:*.*'
        : function (f) { return (f instanceof Folder) || /\.(acb|ase|ai)$/i.test(f.name); };
    var files = File.openDialog('Choose a color book (.acb, .ase, .ai)', filter, true);
    if (!files) return '[]';
    if (!(files instanceof Array)) files = [files];
    var out = [];
    for (var i = 0; i < files.length; i++) out.push(files[i].fsName);
    return pp_json(out);
}

/* Spot color defined by the book's Lab values */
function pp_ensureSpot(doc, name, L, A, B) {
    var sp = null;
    try { sp = doc.spots.getByName(name); } catch (e) { sp = null; }
    if (!sp) {
        sp = doc.spots.add();
        sp.name = name;
        // Set SPOT type before assigning Lab, otherwise Illustrator throws MRAP
        sp.colorType = ColorModel.SPOT;
        var lab = new LabColor(); lab.l = L; lab.a = A; lab.b = B;
        try { sp.color = lab; }
        catch (e1) {
            // fallback: define via RGB/CMYK equivalent
            var rgb = app.convertSampleColor(ImageColorSpace.LAB, [L, A, B],
                doc.documentColorSpace === DocumentColorSpace.CMYK ? ImageColorSpace.CMYK : ImageColorSpace.RGB,
                ColorConvertPurpose.defaultpurpose);
            var c;
            if (rgb.length === 4) { c = new CMYKColor(); c.cyan = rgb[0]; c.magenta = rgb[1]; c.yellow = rgb[2]; c.black = rgb[3]; }
            else { c = new RGBColor(); c.red = rgb[0]; c.green = rgb[1]; c.blue = rgb[2]; }
            sp.color = c;
        }
    }
    var sc = new SpotColor(); sc.spot = sp; sc.tint = 100;
    return sc;
}

function pp_paint(it, sc, stroke, depth) {
    if (depth > 30) return 0;
    var n = 0, i;
    switch (it.typename) {
        case 'PathItem':
            if (stroke) { it.stroked = true; it.strokeColor = sc; } else { it.filled = true; it.fillColor = sc; }
            return 1;
        case 'CompoundPathItem':
            for (i = 0; i < it.pathItems.length; i++) n += pp_paint(it.pathItems[i], sc, stroke, depth + 1);
            return n;
        case 'GroupItem':
            for (i = 0; i < it.pageItems.length; i++) n += pp_paint(it.pageItems[i], sc, stroke, depth + 1);
            return n;
        case 'TextFrame':
            if (stroke) it.textRange.characterAttributes.strokeColor = sc; else it.textRange.characterAttributes.fillColor = sc;
            return 1;
        case 'TextRange':
            if (stroke) it.characterAttributes.strokeColor = sc; else it.characterAttributes.fillColor = sc;
            return 1;
    }
    return 0;
}

function pp_apply(name, L, A, B, stroke) {
    try {
        if (!app.documents.length) return pp_json({ ok: false, msg: 'No document open' });
        var d = app.activeDocument, sc = pp_ensureSpot(d, name, L, A, B), sel = d.selection, n = 0;
        if (sel && sel.typename === 'TextRange') n = pp_paint(sel, sc, stroke, 0);
        else if (sel && sel.length) for (var i = 0; i < sel.length; i++) n += pp_paint(sel[i], sc, stroke, 0);
        if (!n) {
            if (stroke) d.defaultStrokeColor = sc; else d.defaultFillColor = sc;
        }
        app.redraw();
        return pp_json({ ok: true, count: n });
    } catch (e) { return pp_json({ ok: false, msg: String(e) }); }
}

function pp_addSwatch(name, L, A, B) {
    try {
        if (!app.documents.length) return pp_json({ ok: false, msg: 'No document open' });
        var d = app.activeDocument, existed = false;
        try { d.swatches.getByName(name); existed = true; } catch (e) { }
        if (!existed) pp_ensureSpot(d, name, L, A, B);
        return pp_json({ ok: true, existed: existed });
    } catch (e) { return pp_json({ ok: false, msg: String(e) }); }
}

/* All screen sizes in points, used to detect a magnified panel */
function pp_screenInfo() {
    try {
        var sc = $.screens, out = [];
        for (var i = 0; i < sc.length; i++) out.push({ w: sc[i].right - sc[i].left, h: sc[i].bottom - sc[i].top });
        return pp_json({ screens: out });
    } catch (e) { return pp_json({ screens: [] }); }
}
