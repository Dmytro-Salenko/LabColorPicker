/* LabColorPicker — panel logic */
(function () {
  'use strict';
  var CM = window.ColorMath, PR = window.SwatchParsers;
  var CEP = window.__adobe_cep__ || null;
  var MOCK = window.PPL_MOCK || null;   // browser testing only
  var NEAREST_COUNT = 6;                // best match + 5 more
  var POLL_MS = 350;

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    lib: $('libSelect'), search: $('search'), grid: $('grid'), count: $('count'), picker: $('btnPicker'),
    cmpYour: $('cmpYour'), cmpPan: $('cmpPantone'), cmpPanLabel: $('cmpPantoneLabel'), selName: $('selName'),
    selInfo: $('selInfo'), yourChip: $('yourChip'), yourInfo: $('yourInfo'), nearest: $('nearest'),
    status: $('status'), apply: $('btnApply'), add: $('btnAdd'), imp: $('btnImport'), size: $('btnSize')
  };

  var state = {
    sources: [], libId: null, colors: [], filtered: [], target: null, selected: null, matches: [],
    picker: false, busy: false, lastSig: '', cache: {}, filterTokens: []
  };

  // ---------- helpers ----------
  function store(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem('ppl.' + k));
      localStorage.setItem('ppl.' + k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  function host(script) {
    return new Promise(function (res) {
      if (MOCK) return res(MOCK.host(script));
      if (!CEP) return res('');
      CEP.evalScript(script, function (r) { res(r); });
    });
  }
  function hostJSON(script) {
    return host(script).then(function (r) {
      if (!r || r === 'EvalScript error.' || r === 'undefined') throw new Error('Illustrator script error: ' + script.split('(')[0]);
      return JSON.parse(r);
    });
  }
  function readBase64(path) {
    if (MOCK) return Promise.resolve(MOCK.readBase64(path));
    var r = window.cep && window.cep.fs ? window.cep.fs.readFile(path, window.cep.encoding.Base64) : { err: 1 };
    if (r.err) return Promise.reject(new Error('Cannot read file: ' + path));
    return Promise.resolve(r.data);
  }
  function n1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '').replace(/^-0$/, '0'); }
  function labStr(l) { return 'Lab ' + n1(l[0]) + ' / ' + n1(l[1]) + ' / ' + n1(l[2]); }
  function baseName(p) { return String(p).split(/[\\\/]/).pop().replace(/\.(acb|ase|ai)$/i, ''); }
  function extOf(p) { var m = /\.([a-z]+)$/i.exec(p); return m ? m[1].toLowerCase() : ''; }
  function setStatus(t, err) { el.status.textContent = t; el.status.title = t; el.status.className = 'status ellip' + (err ? ' err' : ''); }
  function hexOf(c) { return c.hex || (c.hex = CM.labToHex(c.lab)); }

  // ---------- Illustrator theme & font ----------
  function applyTheme() {
    if (!CEP) return;
    try {
      var env = JSON.parse(CEP.getHostEnvironment()), skin = env.appSkinInfo;
      var c = skin.panelBackgroundColor.color;
      var r = Math.round(c.red), g = Math.round(c.green), b = Math.round(c.blue);
      var light = (r + g + b) / 3 > 140;
      document.body.classList.toggle('light', light);
      var st = document.documentElement.style;
      var sh = function (d) { return 'rgb(' + [r, g, b].map(function (v) { return Math.max(0, Math.min(255, v + d)); }).join(',') + ')'; };
      st.setProperty('--bg', 'rgb(' + r + ',' + g + ',' + b + ')');
      st.setProperty('--field', light ? '#fafafa' : sh(-12));
      st.setProperty('--field-hover', light ? '#fff' : sh(-6));
      st.setProperty('--field-border', light ? sh(-50) : sh(-24));
      st.setProperty('--grid-bg', light ? sh(-12) : sh(-10));
      st.setProperty('--sep', light ? sh(-35) : sh(-18));
      st.setProperty('--text', light ? '#1e1e1e' : (r < 60 ? '#d6d6d6' : '#ececec'));
      if (skin.baseFontSize) st.setProperty('--font', Math.max(10, Math.min(13, Math.round(skin.baseFontSize + 1))) + 'px');
    } catch (e) { }
  }

  // ---------- UI scale fix ----------
  // On some Mac setups Illustrator renders CEP panels at 2x. Compare the screen size Illustrator
  // reports ($.screens, in points) with what the panel sees; if the panel is zoomed, undo it.
  function fixScale() {
    var manual = store('uiScale');
    var diag = { dpr: window.devicePixelRatio, innerW: window.innerWidth, outerW: window.outerWidth, screenW: screen.width, manual: manual };
    return hostJSON('pp_screenInfo()').catch(function () { return null; }).then(function (s) {
      var zoom = 1, sw = screen.width, shh = screen.height;
      if (s && s.screens && s.screens.length && sw) {
        diag.hostScreens = s.screens;
        var exact = s.screens.some(function (x) { return Math.abs(x.w - sw) <= 2 && Math.abs(x.h - shh) <= 2; });
        if (!exact) {
          // the panel sees a screen N times smaller than any real one -> it is magnified N times
          var best = null;
          s.screens.forEach(function (x) {
            var rw = x.w / sw, rh = x.h / shh;
            if (rw > 1.2 && rw < 4 && Math.abs(rw - rh) < 0.06 && (!best || Math.abs(rw - Math.round(rw * 2) / 2) < Math.abs(best - Math.round(best * 2) / 2))) best = rw;
          });
          if (best) { diag.ratio = best; zoom = 1 / best; }
        }
      }
      if (manual) zoom = zoom * manual;
      diag.applied = zoom;
      document.documentElement.style.zoom = zoom === 1 ? '' : String(zoom);
      writeDiag(diag);
    });
  }
  function writeDiag(d) {
    try {
      if (!CEP || !window.cep) return;
      var dir = CEP.getSystemPath('userData') + '/LabColorPicker';
      window.cep.fs.makedir(dir);
      window.cep.fs.writeFile(dir + '/diag.json', JSON.stringify(d));
    } catch (e) { }
  }

  // ---------- libraries ----------
  function libDisplayName(src) {
    var names = store('names') || {};
    return src.name || names[src.path] || baseName(src.path);
  }

  function refreshSources() {
    var imports = store('imports') || [];
    var p = MOCK ? Promise.resolve(MOCK.scan()) : hostJSON('pp_scanBooks()').catch(function () { return []; });
    return p.then(function (found) {
      var list = [], seen = {};
      imports.forEach(function (path) { if (!seen[path]) { seen[path] = 1; list.push({ id: path, path: path, type: extOf(path), group: 'imp' }); } });
      found.forEach(function (f) { if (!seen[f.path]) { seen[f.path] = 1; list.push({ id: f.path, path: f.path, type: extOf(f.path), group: 'inst' }); } });
      list.push({ id: 'doc', type: 'doc', group: 'doc', name: 'Document Swatches' });
      list.forEach(function (s) { s.label = libDisplayName(s); });
      var order = { imp: 0, inst: 1, doc: 2 };
      var pant = function (s) { return /pantone/i.test(s.label) ? 0 : 1; };
      list.sort(function (a, b) { return order[a.group] - order[b.group] || pant(a) - pant(b) || a.label.localeCompare(b.label); });
      state.sources = list;
      renderLibSelect();
    });
  }

  function renderLibSelect() {
    var groups = { imp: 'Imported', inst: 'Installed Color Books', doc: 'Document' }, html = '', cur = null;
    state.sources.forEach(function (s) {
      if (s.group !== cur) { if (cur) html += '</optgroup>'; html += '<optgroup label="' + groups[s.group] + '">'; cur = s.group; }
      html += '<option value="' + encodeURIComponent(s.id) + '">' + s.label.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</option>';
    });
    el.lib.innerHTML = html + '</optgroup>';
    var want = state.libId || store('lastLib');
    var pick = state.sources.filter(function (s) { return s.id === want; })[0]
      || state.sources.filter(function (s) { return /pantone/i.test(s.label); })[0]
      || state.sources[0];
    if (pick) el.lib.value = encodeURIComponent(pick.id);
  }

  function currentSource() {
    var id = decodeURIComponent(el.lib.value || '');
    return state.sources.filter(function (s) { return s.id === id; })[0];
  }

  // CMYK-defined books: convert through Illustrator's color profile (more accurate than a formula)
  function refineCmyk(lib) {
    var need = lib.colors.filter(function (c) { return c.cmyk; });
    if (!need.length || MOCK || !CEP) return Promise.resolve(lib);
    var chunks = [];
    for (var i = 0; i < need.length; i += 400) chunks.push(need.slice(i, i + 400));
    return chunks.reduce(function (p, ch) {
      return p.then(function () {
        var arg = ch.map(function (c) { return c.cmyk.map(function (v) { return Math.round(v * 100) / 100; }).join(','); }).join(';');
        return hostJSON('pp_cmykBatch("' + arg + '")').then(function (labs) {
          ch.forEach(function (c, k) { if (labs[k]) c.lab = labs[k]; delete c.cmyk; });
        });
      });
    }, Promise.resolve()).then(function () { return lib; }).catch(function () { return lib; });
  }

  function loadSource(src) {
    if (!src) return Promise.resolve({ name: '', colors: [] });
    if (src.type !== 'doc' && state.cache[src.id]) return Promise.resolve(state.cache[src.id]);
    var p;
    if (src.type === 'doc') {
      p = hostJSON('pp_docSwatches()').then(function (r) {
        if (!r.ok) throw new Error('No document open');
        return { name: r.name, colors: r.colors };
      });
    } else if (src.type === 'ai') {
      var cached = store('ai:' + src.path);
      p = cached ? Promise.resolve(cached) : hostJSON('pp_readAiLibrary(' + JSON.stringify(src.path) + ')').then(function (r) {
        if (!r.ok) throw new Error(r.msg || 'Could not open the library');
        var lib = { name: r.name, colors: r.colors };
        store('ai:' + src.path, lib);
        return lib;
      });
    } else {
      p = readBase64(src.path).then(function (b64) {
        var bytes = PR.base64ToBytes(b64);
        var lib = src.type === 'ase' ? PR.parseASE(bytes, baseName(src.path)) : PR.parseACB(bytes);
        // some books store a temp file name instead of a title ("tmpDDD0.tmp.acb")
        if (!lib.name || /^tmp|\.(acb|ase|tmp)$/i.test(lib.name)) lib.name = baseName(src.path).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
        return refineCmyk(lib);
      });
    }
    return p.then(function (lib) {
      if (src.type !== 'doc') {
        state.cache[src.id] = lib;
        var names = store('names') || {};
        if (lib.name && names[src.path] !== lib.name) { names[src.path] = lib.name; store('names', names); src.label = lib.name; renderLibSelect(); }
      }
      return lib;
    });
  }

  function selectLibrary() {
    var src = currentSource();
    if (!src) { state.colors = []; renderAll(); return; }
    state.libId = src.id; store('lastLib', src.id);
    setStatus('Loading…');
    loadSource(src).then(function (lib) {
      state.colors = lib.colors;
      state.selected = null;
      computeMatches();
      renderAll();
      if (state.selected) scrollToSelected();
      setStatus(statusIdle());
    }).catch(function (e) {
      state.colors = []; renderAll(); setStatus(e.message, true);
    });
  }

  // ---------- matching ----------
  function computeMatches() {
    if (!state.target) { state.matches = []; return; }
    var t = state.target.lab;
    var all = state.colors.map(function (c) { return { c: c, de: CM.deltaE2000(t, c.lab) }; });
    all.sort(function (a, b) { return a.de - b.de; });
    state.matches = all.slice(0, NEAREST_COUNT);
    state.selected = state.matches.length ? state.matches[0].c : null;
  }

  function setTarget(t) {
    state.target = t;
    computeMatches();
    renderAll();
    if (state.selected) scrollToSelected();
  }

  // ---------- rendering ----------
  function renderGrid() {
    var q = state.filterTokens;
    var list = q.length ? state.colors.filter(function (c) {
      var n = c.name.toLowerCase();
      for (var i = 0; i < q.length; i++) if (n.indexOf(q[i]) < 0) return false;
      return true;
    }) : state.colors;
    state.filtered = list;
    var frag = document.createDocumentFragment();
    list.forEach(function (c, i) {
      var d = document.createElement('div');
      d.className = 'sw' + (c.spot !== false ? ' spot' : '') + (c === state.selected ? ' sel' : '');
      d.style.background = hexOf(c);
      d.title = c.name + '\n' + labStr(c.lab) + '  ' + hexOf(c);
      d.dataset.i = i;
      frag.appendChild(d);
    });
    el.grid.innerHTML = '';
    if (!list.length) {
      var e = document.createElement('div'); e.className = 'empty';
      e.innerHTML = state.colors.length ? 'No matches'
        : 'This library is empty.<br>Click the folder icon below to import<br>a .acb, .ase or .ai color book.';
      el.grid.appendChild(e);
    } else el.grid.appendChild(frag);
    var n = list.length;
    el.count.textContent = n + (n === 1 ? ' color' : ' colors');
  }

  function markGridSelection() {
    var prev = el.grid.querySelector('.sw.sel'); if (prev) prev.classList.remove('sel');
    var i = state.filtered.indexOf(state.selected);
    if (i >= 0) el.grid.children[i].classList.add('sel');
  }
  function scrollToSelected() {
    var i = state.filtered.indexOf(state.selected);
    if (i < 0) return;
    var node = el.grid.children[i], g = el.grid;
    var top = node.offsetTop - g.offsetTop;
    if (top < g.scrollTop || top > g.scrollTop + g.clientHeight - 20) g.scrollTop = top - g.clientHeight / 2 + 8;
  }

  function paintHalf(node, hex, lab) {
    node.style.background = hex || '';
    node.classList.toggle('dark', !lab || lab[0] < 58);
  }

  function renderDetails() {
    var t = state.target, s = state.selected;
    paintHalf(el.cmpYour, t ? CM.labToHex(t.lab) : null, t && t.lab);
    el.cmpYour.querySelector('span').textContent = t ? 'Your color' : 'No color picked';
    paintHalf(el.cmpPan, s ? hexOf(s) : null, s && s.lab);
    var de = (t && s) ? CM.deltaE2000(t.lab, s.lab) : null;
    var tag = !s ? 'Swatch' : (/pantone/i.test(s.name) ? 'Pantone' : (s.name.split(' ')[0] || 'Swatch'));
    el.cmpPanLabel.textContent = tag + (de !== null ? ' · ΔE ' + de.toFixed(1) : '');

    el.selName.textContent = s ? s.name : '—';
    el.selInfo.textContent = s ? labStr(s.lab) + '  ' + hexOf(s) : ' ';

    if (t) {
      el.yourChip.className = 'chip filled'; el.yourChip.style.background = CM.labToHex(t.lab);
      el.yourInfo.textContent = 'Your color: ' + t.desc + ' · ' + labStr(t.lab);
    } else {
      el.yourChip.className = 'chip'; el.yourChip.style.background = '';
      el.yourInfo.textContent = 'Your color: none';
    }
    el.yourInfo.title = el.yourInfo.textContent;

    el.nearest.innerHTML = '';
    if (!t) {
      el.nearest.innerHTML = '<div class="hint">Turn on the eyedropper and select an object, or type a #HEX value.</div>';
    } else {
      var yourHex = CM.labToHex(t.lab);
      state.matches.forEach(function (m, i) {
        var r = CM.deRating(m.de);
        var row = document.createElement('div');
        row.className = 'nrow' + (m.c === s ? ' sel' : '');
        row.innerHTML = '<div class="pair"><i style="background:' + yourHex + '"></i><i style="background:' + hexOf(m.c) + '"></i></div>' +
          '<div class="nname"></div><div class="nde" title="' + r.text + '"><span class="dot ' + r.cls + '"></span>ΔE ' + m.de.toFixed(1) + '</div>';
        var nn = row.querySelector('.nname');
        nn.textContent = m.c.name;
        if (i === 0) { var star = document.createElement('span'); star.className = 'best-tag'; star.textContent = '★'; star.title = 'Best match'; nn.appendChild(star); }
        row.title = m.c.name + '  ' + labStr(m.c.lab);
        row.addEventListener('click', function () { selectColor(m.c, true); });
        row.addEventListener('dblclick', function (e) { applySelected(e.shiftKey); });
        el.nearest.appendChild(row);
      });
    }
    el.apply.disabled = el.add.disabled = !s;
  }

  function renderAll() { renderGrid(); renderDetails(); }

  function selectColor(c, scroll) {
    state.selected = c;
    markGridSelection();
    renderDetails();
    if (scroll) scrollToSelected();
  }

  function statusIdle() {
    return state.picker ? 'Eyedropper on — select an object' : 'Eyedropper off';
  }

  // ---------- eyedropper ----------
  function sigOf(r) { return r.lab.map(function (v) { return v.toFixed(2); }).join(',') + '|' + (r.label || ''); }
  function describe(r) {
    var pre = { text: 'text · ', 'default': 'fill · ' }[r.src] || '';
    if (r.model === 'Spot') return pre + r.label + (r.values[0] < 100 ? ' ' + Math.round(r.values[0]) + '%' : '');
    if (r.model === 'CMYK') return pre + 'CMYK ' + r.values.map(function (v) { return Math.round(v); }).join('/');
    if (r.model === 'RGB') return pre + 'RGB ' + CM.rgbToHex(r.values.map(Math.round));
    if (r.model === 'Gray') return pre + 'Gray ' + Math.round(r.values[0]) + '%';
    return pre + r.model;
  }
  function poll() {
    if (!state.picker || state.busy || document.hidden) return;
    state.busy = true;
    hostJSON('pp_getColor()').then(function (r) {
      state.busy = false;
      if (!r.ok) {
        setStatus(r.reason === 'nodoc' ? 'No document open' :
          r.reason === 'nocolor' ? 'Selection has no solid fill' : ('Error: ' + (r.msg || '')), r.reason === 'error');
        return;
      }
      setStatus(statusIdle());
      var sig = sigOf(r);
      if (sig === state.lastSig) return;
      state.lastSig = sig;
      setTarget({ lab: r.lab, desc: describe(r) });
    }).catch(function () { state.busy = false; });
  }
  function togglePicker(on) {
    state.picker = on === undefined ? !state.picker : on;
    el.picker.classList.toggle('on', state.picker);
    store('picker', state.picker);
    state.lastSig = '';
    setStatus(statusIdle());
    if (state.picker) poll();
  }
  // after Apply the object takes the Pantone color — don't treat that as a new pick
  function swallowNextColor() {
    return hostJSON('pp_getColor()').then(function (r) { if (r.ok) state.lastSig = sigOf(r); }).catch(function () { });
  }

  // ---------- actions ----------
  function argsFor(c) {
    return JSON.stringify(c.name) + ',' + c.lab.map(function (v) { return Math.round(v * 100) / 100; }).join(',');
  }
  function applySelected(stroke) {
    var c = state.selected; if (!c) return;
    hostJSON('pp_apply(' + argsFor(c) + ',' + (stroke ? 'true' : 'false') + ')').then(function (r) {
      if (!r.ok) return setStatus(r.msg, true);
      setStatus(r.count ? (c.name + ' → ' + (stroke ? 'stroke' : 'fill') + ' (' + r.count + ')') : (c.name + ' set as default ' + (stroke ? 'stroke' : 'fill')));
      return swallowNextColor();
    }).catch(function (e) { setStatus(e.message, true); });
  }
  function addSwatch() {
    var c = state.selected; if (!c) return;
    hostJSON('pp_addSwatch(' + argsFor(c) + ')').then(function (r) {
      if (!r.ok) return setStatus(r.msg, true);
      setStatus(r.existed ? (c.name + ' is already in Swatches') : (c.name + ' added to Swatches'));
      var s = currentSource(); if (s && s.type === 'doc') selectLibrary();
    }).catch(function (e) { setStatus(e.message, true); });
  }
  function importLibrary() {
    var paths;
    try {
      if (!MOCK && window.cep && window.cep.fs && window.cep.fs.showOpenDialogEx) {
        var r = window.cep.fs.showOpenDialogEx(true, false, 'Choose a color book (.acb, .ase, .ai)', '', ['acb', 'ase', 'ai']);
        if (!r.err) paths = r.data;
      }
    } catch (e) { }
    var p = paths ? Promise.resolve(paths) : hostJSON('pp_openDialog()').catch(function () { return []; });
    p.then(function (list) {
      list = (list || []).filter(function (x) { return /\.(acb|ase|ai)$/i.test(x); });
      if (!list.length) return;
      var imports = store('imports') || [];
      list.forEach(function (x) { if (imports.indexOf(x) < 0) imports.push(x); });
      store('imports', imports);
      state.libId = list[0];
      return refreshSources().then(selectLibrary);
    });
  }
  function removeCurrent() {
    var src = currentSource();
    if (!src || src.group !== 'imp') { setStatus('Only imported libraries can be removed', true); return; }
    store('imports', (store('imports') || []).filter(function (x) { return x !== src.path; }));
    try { localStorage.removeItem('ppl.ai:' + src.path); } catch (e) { }
    delete state.cache[src.id]; state.libId = null;
    refreshSources().then(selectLibrary);
  }
  function clearCache() {
    Object.keys(localStorage).forEach(function (k) { if (k.indexOf('ppl.ai:') === 0 || k === 'ppl.names') localStorage.removeItem(k); });
    state.cache = {};
    refreshSources().then(selectLibrary);
  }
  function setTile(big) {
    document.documentElement.style.setProperty('--tile', big ? '24px' : '16px');
    store('bigTiles', !!big);
  }

  // ---------- search ----------
  function onSearch() {
    var v = el.search.value.trim();
    var hex = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(v) || (/^[0-9a-f]{6}$/i.test(v) && /[a-f]/i.test(v) ? [v, v] : null);
    var lab = /^lab[\s:]*(-?\d+(?:[.,]\d+)?)[\s,\/;]+(-?\d+(?:[.,]\d+)?)[\s,\/;]+(-?\d+(?:[.,]\d+)?)$/i.exec(v);
    if (hex) {
      var rgb = CM.hexToRgb(hex[1]);
      state.filterTokens = [];
      setTarget({ lab: CM.rgbToLab(rgb[0], rgb[1], rgb[2]), desc: 'HEX ' + CM.rgbToHex(rgb) });
      return;
    }
    if (lab) {
      var L = [lab[1], lab[2], lab[3]].map(function (x) { return parseFloat(x.replace(',', '.')); });
      state.filterTokens = [];
      setTarget({ lab: L, desc: 'typed' });
      return;
    }
    state.filterTokens = v.toLowerCase().split(/\s+/).filter(Boolean);
    renderGrid();
  }

  // ---------- events ----------
  el.grid.addEventListener('click', function (e) {
    var d = e.target.closest('.sw'); if (!d) return;
    selectColor(state.filtered[+d.dataset.i], false);
  });
  el.grid.addEventListener('dblclick', function (e) { if (e.target.closest('.sw')) applySelected(e.shiftKey); });
  el.lib.addEventListener('change', selectLibrary);
  var tmr;
  el.search.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(onSearch, 150); });
  el.search.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { clearTimeout(tmr); onSearch(); if (state.filterTokens.length && state.filtered.length) selectColor(state.filtered[0], true); }
    if (e.key === 'Escape') { el.search.value = ''; onSearch(); }
  });
  el.picker.addEventListener('click', function () { togglePicker(); });
  el.apply.addEventListener('click', function (e) { applySelected(e.shiftKey); });
  el.add.addEventListener('click', addSwatch);
  el.imp.addEventListener('click', importLibrary);
  el.size.addEventListener('click', function () { setTile(!store('bigTiles')); scrollToSelected(); });

  // panel flyout menu (≡)
  if (CEP) {
    try {
      CEP.invokeSync('setPanelFlyoutMenu',
        '<Menu><MenuItem Id="import" Label="Import Color Book…"/><MenuItem Id="rescan" Label="Refresh Library List"/>' +
        '<MenuItem Label="---"/><MenuItem Id="remove" Label="Remove Imported Library"/><MenuItem Id="cache" Label="Clear Library Cache"/>' +
        '<MenuItem Label="---"/><MenuItem Label="Panel Size"><MenuItem Id="s1" Label="Auto"/><MenuItem Id="s085" Label="Smaller"/><MenuItem Id="s115" Label="Larger"/></MenuItem></Menu>');
      CEP.addEventListener('com.adobe.csxs.events.flyoutMenuClicked', function (ev) {
        var d = ev && ev.data, id = '';
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { var m = /menuId["'>:\s]*([a-z0-9]+)/i.exec(d); id = m ? m[1] : ''; } }
        if (d && d.menuId) id = d.menuId;
        if (id === 'import') importLibrary();
        else if (id === 'rescan') refreshSources().then(selectLibrary);
        else if (id === 'remove') removeCurrent();
        else if (id === 'cache') clearCache();
        else if (id === 's1' || id === 's085' || id === 's115') { store('uiScale', id === 's1' ? null : (id === 's085' ? 0.85 : 1.15)); fixScale(); }
      });
      CEP.addEventListener('com.adobe.csxs.events.ThemeColorChanged', applyTheme);
      CEP.addEventListener('documentAfterActivate', function () {
        state.lastSig = '';
        var s = currentSource(); if (s && s.type === 'doc') selectLibrary();
      });
    } catch (e) { }
  }

  // ---------- start ----------
  applyTheme();
  setTile(!!store('bigTiles'));
  fixScale();
  window.addEventListener('resize', function () { clearTimeout(window.__ppr); window.__ppr = setTimeout(fixScale, 300); });
  setInterval(poll, POLL_MS);
  refreshSources().then(function () {
    selectLibrary();
    togglePicker(store('picker') !== false);
  });

  window.PPL = { state: state, setTarget: setTarget };
})();
