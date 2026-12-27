(function () {
  'use strict';
  var M = AbundanceModel;
  var T = JSON.parse(document.getElementById('strings').textContent);
  var LOCALE = document.documentElement.lang;
  var PRESETS = ['modest', 'substantial', 'extreme'];
  var EPS = 1e-9;

  var root = document.documentElement;
  var state = { country: root.dataset.country, pace: 1, shared: 0, abroad: 0, pinned: {}, household: 'knowledge_low' };
  var published = {}, presets = [], grid = [], fineGrid = true, current = null;

  function $(id) { return document.getElementById(id); }

  /* ---------- numbers and text ---------- */

  function number(x, digits, sign) {
    var rounded = Number(x.toFixed(digits));
    return new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: digits, maximumFractionDigits: digits,
      signDisplay: sign ? 'exceptZero' : 'auto'
    }).format(rounded === 0 ? 0 : rounded).replace('-', '\u2212');
  }
  function percent(x, digits, sign) {
    return T.percent.replace('{x}', number(100 * x, digits === undefined ? 0 : digits, sign));
  }
  function change(x) {
    return percent(x, Math.abs(100 * x) < 9.95 ? 1 : 0, true);
  }
  function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, function (all, key) { return values[key]; });
  }
  function level(series, k) { return Math.exp(series[k]) - 1; }
  function households() { return M.COUNTRIES[state.country].households; }
  function household(key) {
    return households().filter(function (h) { return h.key === key; })[0];
  }
  function nameOf(key) { return T.households[state.country][key]; }
  /* The paper knows no other countries. Only the German page asks what goes abroad. */
  function abroad() { return state.country === 'de' ? state.abroad : 0; }

  /* ---------- drawing ---------- */

  function el(parent, tag, attributes, text) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag), k;
    for (k in attributes) node.setAttribute(k, attributes[k]);
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function canvas(holder, w, h, label) {
    holder.textContent = '';
    return el(holder, 'svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': label });
  }
  function line(points) {
    return points.map(function (p, i) {
      return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2);
    }).join('');
  }
  function linear(d0, d1, r0, r1) {
    return function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); };
  }
  function cells(row, values, tag) {
    values.forEach(function (v) {
      var c = document.createElement(tag || 'td');
      c.textContent = v;
      row.appendChild(c);
    });
  }
  function table(holder, head, rows) {
    holder.textContent = '';
    var t = document.createElement('table');
    cells(t.createTHead().insertRow(), head, 'th');
    var body = t.createTBody();
    rows.forEach(function (r) { cells(body.insertRow(), r); });
    holder.appendChild(t);
  }

  /* ---------- tooltip ---------- */

  var tip = $('tip');
  function showTip(event, text) {
    tip.textContent = text;
    tip.classList.add('on');
    var x = event.clientX + 14, y = event.clientY + 14;
    if (x + tip.offsetWidth > window.innerWidth - 8) x = event.clientX - tip.offsetWidth - 14;
    if (y + tip.offsetHeight > window.innerHeight - 8) y = event.clientY - tip.offsetHeight - 14;
    tip.style.left = Math.max(4, x) + 'px';
    tip.style.top = y + 'px';
  }
  function hideTip() { tip.classList.remove('on'); }

  /* ---------- figure 1: paths ---------- */

  function rateC(s, k) { return s.U_C[k] / (s.U_C[k] + s.ell_C[k]); }

  var PANELS = [
    { id: 'gdp', value: function (s, k) { return level(s.lnY, k); }, signed: true },
    { id: 'wage_C', value: function (s, k) { return level(s.lnW_C, k); }, signed: true },
    { id: 'wage_N', value: function (s, k) { return level(s.lnW_N, k); }, signed: true },
    { id: 'jobless', value: rateC, signed: false }
  ];

  function atPreset() {
    if (Object.keys(state.pinned).length) return -1;
    var i = Math.round(state.pace);
    return Math.abs(state.pace - i) < EPS ? i : -1;
  }

  function drawPaths() {
    var first = 12, last = current.sim.last, own = atPreset();   // month 12 is January 2025
    var runs = presets.map(function (p, i) { return { sim: p, name: T.presets[PRESETS[i]], preset: i }; });
    var months = [], k;
    for (k = first; k <= last; k++) months.push(k);

    function extent(panels) {
      var lo = 0, hi = 0;
      panels.forEach(function (p) {
        runs.concat([{ sim: current.sim }]).forEach(function (r) {
          months.forEach(function (m) {
            var v = p.value(r.sim.series, m);
            lo = Math.min(lo, v); hi = Math.max(hi, v);
          });
        });
      });
      return [lo, hi];
    }
    var shared = extent(PANELS.slice(0, 3));
    var domain = [Math.min(-0.15, Math.floor(shared[0] * 20) / 20), Math.max(0.35, Math.ceil(shared[1] * 20) / 20)];
    var domainU = [0, Math.max(0.2, Math.ceil(extent([PANELS[3]])[1] * 20) / 20)];

    PANELS.forEach(function (panel) {
      var holder = $('panel-' + panel.id), w = Math.max(140, holder.clientWidth), h = 178;
      var left = 32, right = w - (w < 190 ? 50 : 66), top = 10, bottom = h - 20;
      var dom = panel.signed ? domain : domainU;
      var x = linear(first, last, left, right), y = linear(dom[0], dom[1], bottom, top);
      var end = panel.value(current.sim.series, last);
      var svg = canvas(holder, w, h, fill(T.panel_label, {
        what: T.panels[panel.id], value: percent(end, 1, panel.signed),
        modest: percent(panel.value(presets[0].series, last), 1, panel.signed),
        substantial: percent(panel.value(presets[1].series, last), 1, panel.signed),
        extreme: percent(panel.value(presets[2].series, last), 1, panel.signed)
      }));

      var step = (dom[1] - dom[0]) > 0.7 ? 0.5 : (panel.signed ? 0.1 : 0.05), v;
      for (v = Math.ceil(dom[0] / step - EPS) * step; v <= dom[1] + EPS; v += step) {
        el(svg, 'text', { x: left - 6, y: y(v) + 3.5, 'text-anchor': 'end' }, number(100 * v, 0, panel.signed));
      }
      el(svg, 'line', { x1: left, x2: right, y1: y(0), y2: y(0), stroke: 'var(--rule)', 'stroke-width': 1 });
      el(svg, 'text', { x: left, y: h - 4 }, '2025');
      el(svg, 'text', { x: right, y: h - 4, 'text-anchor': 'middle' }, '2030');

      function path(sim) {
        return line(months.map(function (m) { return [x(m), y(panel.value(sim.series, m))]; }));
      }
      var labels = [];
      runs.forEach(function (r) {
        if (r.preset === own) return;
        el(svg, 'path', { d: path(r.sim), fill: 'none', stroke: 'var(--ghost)', 'stroke-width': 1.25 });
        labels.push({ y: y(panel.value(r.sim.series, last)), text: r.name });
      });
      el(svg, 'path', { d: path(current.sim), fill: 'none', stroke: 'var(--ember)', 'stroke-width': 2 });
      labels.push({ y: y(end), text: percent(end, 1, panel.signed), strong: true });

      // Keep the labels apart: the reader's own value stays at its line, the others give way.
      labels.sort(function (a, b) { return a.y - b.y; });
      var mine = labels.findIndex(function (l) { return l.strong; }), i;
      for (i = mine - 1; i >= 0; i--) labels[i].y = Math.min(labels[i].y, labels[i + 1].y - 13);
      for (i = mine + 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 13);
      labels.forEach(function (l) {
        if (!l.strong && w < 190) return;   // no room for names on a phone; the table has them
        el(svg, 'text', { x: right + 6, y: l.y + 3.5, 'class': l.strong ? 'strong' : 'tag' }, l.text);
      });

      var hair = el(svg, 'line', { y1: top, y2: bottom, stroke: 'var(--muted)', 'stroke-width': 1, visibility: 'hidden' });
      var hit = el(svg, 'rect', { x: left, y: top, width: right - left, height: bottom - top, fill: 'transparent' });
      hit.addEventListener('pointermove', function (e) {
        var box = svg.getBoundingClientRect();
        var m = Math.round(first + ((e.clientX - box.left) * w / box.width - left) / (right - left) * (last - first));
        m = Math.max(first, Math.min(last, m));
        hair.setAttribute('x1', x(m)); hair.setAttribute('x2', x(m));
        hair.setAttribute('visibility', 'visible');
        var date = new Date(Date.UTC(2024, m, 1)).toLocaleDateString(LOCALE, { month: 'short', year: 'numeric', timeZone: 'UTC' });
        var rows = [percent(panel.value(current.sim.series, m), 1, panel.signed) + '  ' + T.yours];
        runs.forEach(function (r) {
          if (r.preset !== own) rows.push(percent(panel.value(r.sim.series, m), 1, panel.signed) + '  ' + r.name);
        });
        showTip(e, date + '\n' + rows.join('\n'));
      });
      hit.addEventListener('pointerleave', function () { hair.setAttribute('visibility', 'hidden'); hideTip(); });
    });

    var all = presets.concat([current.sim]);
    function row(name, value) { return [name].concat(all.map(value)); }
    table($('table-paths'), [T.table.measure].concat(PRESETS.map(function (p) { return T.presets[p]; }), [T.yours]), [
      row(T.panels.gdp, function (s) { return percent(level(s.series.lnY, last), 1, true); }),
      row(T.table.wage_avg, function (s) { return percent(level(s.series.lnW_avg, last), 1, true); }),
      row(T.panels.wage_C, function (s) { return percent(level(s.series.lnW_C, last), 1, true); }),
      row(T.panels.wage_N, function (s) { return percent(level(s.series.lnW_N, last), 1, true); }),
      row(T.panels.jobless, function (s) { return percent(rateC(s.series, last), 1); }),
      row(T.table.jobless_all, function (s) { return percent(s.series.U_C[last] + s.series.U_N[last], 1); }),
      row(T.table.labor_share, function (s) { return percent(s.cal.s_L * Math.exp(s.series.lnSL[last]), 1); }),
      row(T.table.net_return, function (s) { return percent(s.series.net_return[last], 1); })
    ]);
  }

  /* ---------- figure 2: households ---------- */

  function drawHouseholds() {
    var holder = $('households'), w = Math.max(280, holder.clientWidth), wide = w >= 640;
    var rows = households().map(function (h) {
      return {
        name: nameOf(h.key)[0], sub: nameOf(h.key)[1],
        none: M.incomeChange(current.acc, h, 0, abroad()), all: M.incomeChange(current.acc, h, 1, abroad()),
        now: M.incomeChange(current.acc, h, state.shared, abroad()),
        breakEven: M.breakEvenShare(current.acc, h, abroad())
      };
    });
    var top = rows.reduce(function (m, r) { return Math.max(m, r.none, r.all); }, 1);
    var domain = [-1, Math.ceil(top * 2 - EPS) / 2];
    var left = wide ? 292 : 10, right = w - 66, head = 26, rowHeight = wide ? 50 : 70;
    var h = head + rows.length * rowHeight, x = linear(domain[0], domain[1], left, right);
    var svg = canvas(holder, w, h, T.households_label + ' ' + rows.map(function (r) {
      return r.name + ', ' + r.sub + ': ' + change(r.now);
    }).join('; ') + '.');

    for (var v = domain[0]; v <= domain[1] + EPS; v += 0.5) {
      var zero = Math.abs(v) < EPS;
      el(svg, 'line', { x1: x(v), x2: x(v), y1: head - 6, y2: h - 8, stroke: zero ? 'var(--muted)' : 'var(--hairline)', 'stroke-width': 1 });
      if (!wide && Math.abs(v % 1) > EPS) continue;   // a phone has room for every second label
      el(svg, 'text', { x: x(v), y: 12, 'text-anchor': v === -1 && !wide ? 'start' : 'middle' }, zero ? T.as_before : percent(v, 0, true));
    }
    rows.forEach(function (r, i) {
      var y0 = head + i * rowHeight, y = y0 + (wide ? 21 : 50);
      el(svg, 'text', { x: wide ? 0 : left, y: y0 + 18, 'class': 'name' + (wide ? '' : ' halo') }, r.name);
      el(svg, 'text', { x: wide ? 0 : left, y: y0 + 34, 'class': 'sub' + (wide ? '' : ' halo') }, r.sub);
      el(svg, 'line', { x1: x(r.none), x2: x(r.all), y1: y, y2: y, stroke: 'var(--ghost)', 'stroke-width': 2 });
      el(svg, 'circle', { cx: x(r.none), cy: y, r: 3.5, fill: 'var(--surface)', stroke: 'var(--ghost)', 'stroke-width': 2 });
      el(svg, 'line', { x1: x(r.all), x2: x(r.all), y1: y - 6, y2: y + 6, stroke: 'var(--ghost)', 'stroke-width': 2 });
      var tone = r.now < -0.0005 ? 'var(--ember)' : (r.now > 0.0005 ? 'var(--steel)' : 'var(--ink)');
      el(svg, 'circle', { cx: x(r.now), cy: y, r: 6, fill: tone, stroke: 'var(--surface)', 'stroke-width': 2 });
      el(svg, 'text', { x: w, y: y + 4, 'text-anchor': 'end', 'class': 'strong', style: 'font-size:13px' }, change(r.now));
      var hit = el(svg, 'rect', { x: left, y: y - 16, width: right - left, height: 32, fill: 'transparent' });
      hit.addEventListener('pointermove', function (e) {
        showTip(e, r.name + '\n' + change(r.none) + '  ' + T.table.none + '\n' + change(r.now) + '  ' + T.yours +
          '\n' + change(r.all) + '  ' + T.table.all);
      });
      hit.addEventListener('pointerleave', hideTip);
    });

    table($('table-households'), [T.table.household, T.table.none, T.yours, T.table.all, T.table.break_even], rows.map(function (r) {
      return [r.name + ', ' + r.sub, change(r.none), change(r.now), change(r.all),
        r.breakEven === null ? T.table.never : (r.breakEven === 0 ? T.table.no_loss : percent(r.breakEven))];
    }));
  }

  /* ---------- figure 3: pace against sharing ---------- */

  var map = null;

  function drawMap() {
    var holder = $('map'), w = Math.max(280, holder.clientWidth), h = w < 560 ? 340 : 400;
    var left = 46, right = w - 14, top = 28, bottom = h - 40, small = w < 560;
    var x = linear(0, 2, left, right), y = linear(0, 1, bottom, top);
    var hh = household(state.household), name = nameOf(state.household).join(', ');
    var svg = canvas(holder, w, h, fill(T.map_label, { household: name }));
    map = { svg: svg, w: w, x0: left, x1: right, y0: bottom, y1: top };

    var defs = el(svg, 'defs', {}), clip = el(defs, 'clipPath', { id: 'plane' });
    el(clip, 'rect', { x: left, y: top, width: right - left, height: bottom - top });

    // Income is linear in the shared part: change = none + (all - none) * shared at every pace.
    var known = grid.filter(function (g) { return g.acc; }).map(function (g) {
      var none = M.incomeChange(g.acc, hh, 0, abroad());
      return { pace: g.pace, none: none, slope: M.incomeChange(g.acc, hh, 1, abroad()) - none };
    });
    var fine = [], i, j;
    for (i = 0; i + 1 < known.length; i++) {
      for (j = 0; j < 8; j++) {
        var f = j / 8, a = known[i], b = known[i + 1];
        fine.push({ pace: a.pace + f * (b.pace - a.pace), none: a.none + f * (b.none - a.none), slope: a.slope + f * (b.slope - a.slope) });
      }
    }
    if (known.length) fine.push(known[known.length - 1]);

    var plane = el(svg, 'g', { 'clip-path': 'url(#plane)' });
    el(plane, 'rect', { x: left, y: top, width: right - left, height: bottom - top, fill: 'var(--steel-wash)' });
    function clamp(v) { return Math.max(0, Math.min(1, v)); }
    var lower = [], upper = [];
    fine.forEach(function (p) {
      var root = Math.abs(p.slope) < EPS ? (p.none < 0 ? 1 : 0) : clamp(-p.none / p.slope);
      var losing = p.slope >= 0 ? [0, root] : [root, 1];
      lower.push([x(p.pace), y(losing[0])]);
      upper.push([x(p.pace), y(losing[1])]);
    });
    if (fine.length) {
      var region = line(lower.concat(upper.reverse())) + 'Z';
      el(plane, 'path', { d: region, fill: 'var(--surface)' });
      el(plane, 'path', { d: region, fill: 'var(--ember-wash)' });
    }

    var lo = Infinity, hi = -Infinity;
    fine.forEach(function (p) {
      lo = Math.min(lo, p.none, p.none + p.slope);
      hi = Math.max(hi, p.none, p.none + p.slope);
    });
    var step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1].filter(function (s) { return (hi - lo) / s <= 8; })[0] || 1;
    var labels = [];
    for (var n = Math.ceil(lo / step - EPS); n * step <= hi + EPS; n++) {
      var L = n * step, inside = [], points = [];
      fine.forEach(function (p) {
        if (Math.abs(p.slope) < EPS) return;
        var s = (L - p.none) / p.slope;
        points.push([x(p.pace), y(Math.max(-3, Math.min(4, s)))]);
        if (s >= 0.04 && s <= 0.96) inside.push([x(p.pace), y(s)]);
      });
      if (!points.length) continue;
      el(plane, 'path', {
        d: line(points), fill: 'none', 'stroke-linejoin': 'round',
        stroke: n === 0 ? 'var(--ink)' : 'var(--ghost)', 'stroke-width': n === 0 ? 2 : 1
      });
      if (inside.length) labels.push({ at: inside, text: n === 0 ? T.breaks_even : percent(L, step < 0.01 ? 1 : 0, true), strong: n === 0 });
    }

    var places = [
      { at: [0.06, 0.05], anchor: 'start', text: T.places.mundane },
      { at: [1.96, 0.05], anchor: 'end', text: T.places.feudal },
      { at: [1.96, 0.93], anchor: 'end', text: T.places.pluralist }
    ];
    var taken = places.map(function (p) {
      var width = p.text.length * 7.6, px = x(p.at[0]), py = y(p.at[1]);
      return p.anchor === 'start' ? [px, py - 16, px + width, py + 6] : [px - width, py - 16, px, py + 6];
    });
    function free(box) {
      return box[0] > left + 2 && box[2] < right - 2 && taken.every(function (t) {
        return box[2] < t[0] || box[0] > t[2] || box[3] < t[1] || box[1] > t[3];
      });
    }
    labels.sort(function (p, q) { return (q.strong ? 1 : 0) - (p.strong ? 1 : 0); });
    labels.forEach(function (l) {
      var middle = Math.floor(l.at.length / 2), half = l.text.length * 3.5 + 3;
      for (var d = 0; d <= middle; d++) {
        for (var side = -1; side <= 1; side += 2) {
          var p = l.at[middle + side * d];
          if (!p) continue;
          var box = [p[0] - half, p[1] - 9, p[0] + half, p[1] + 9];
          if (!free(box)) continue;
          taken.push(box);
          el(svg, 'text', { x: p[0], y: p[1] + 4, 'text-anchor': 'middle', 'class': 'halo' + (l.strong ? ' strong' : '') }, l.text);
          return;
        }
      }
    });
    places.forEach(function (p) {
      el(svg, 'text', { x: x(p.at[0]), y: y(p.at[1]), 'text-anchor': p.anchor, 'class': 'place' + (small ? ' halo' : '') }, p.text);
    });

    el(svg, 'text', { x: 0, y: 12, 'class': 'sub' }, abroad() > 0 ? T.axis_shared_home : T.axis_shared);
    [0, 0.5, 1].forEach(function (v) {
      el(svg, 'text', { x: left - 7, y: y(v) + 4, 'text-anchor': 'end' }, percent(v));
    });
    PRESETS.forEach(function (p, k) {
      el(svg, 'line', { x1: x(k), x2: x(k), y1: bottom, y2: bottom + 5, stroke: 'var(--muted)' });
      el(svg, 'text', { x: x(k), y: bottom + 18, 'text-anchor': ['start', 'middle', 'end'][k] }, T.presets[p]);
    });
    if (!small) el(svg, 'text', { x: right, y: h - 5, 'text-anchor': 'end', 'class': 'sub' }, T.beyond);

    el(svg, 'line', { x1: x(state.pace), x2: x(state.pace), y1: y(state.shared), y2: bottom, stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '2 3' });
    el(svg, 'line', { x1: left, x2: x(state.pace), y1: y(state.shared), y2: y(state.shared), stroke: 'var(--ink)', 'stroke-width': 1, 'stroke-dasharray': '2 3' });
    el(svg, 'circle', { cx: x(state.pace), cy: y(state.shared), r: 8, fill: 'var(--ink)', stroke: 'var(--surface)', 'stroke-width': 2.5 });

    var be = M.breakEvenShare(current.acc, hh, abroad());
    var needs = abroad() > 0 ? T.verdict.needs_home : T.verdict.needs;
    $('verdict').textContent = fill(be === null ? T.verdict.never : (be === 0 ? T.verdict.no_loss : needs), {
      household: name, share: be === null ? '' : percent(be),
      change: change(M.incomeChange(current.acc, hh, state.shared, abroad()))
    });
  }

  function fromMap(event) {
    var box = map.svg.getBoundingClientRect(), scale = map.w / box.width;
    var px = (event.clientX - box.left) * scale, py = (event.clientY - box.top) * scale;
    var pace = 2 * (px - map.x0) / (map.x1 - map.x0), shared = (map.y0 - py) / (map.y0 - map.y1);
    set({
      pace: Math.max(0, Math.min(2, Math.round(pace * 20) / 20)),
      shared: Math.max(0, Math.min(1, Math.round(shared * 20) / 20))
    });
  }
  (function () {
    var holder = $('map'), dragging = false;
    holder.addEventListener('pointerdown', function (e) {
      dragging = true;
      holder.setPointerCapture(e.pointerId);
      fromMap(e);
    });
    holder.addEventListener('pointermove', function (e) { if (dragging) fromMap(e); });
    ['pointerup', 'pointercancel'].forEach(function (n) {
      holder.addEventListener(n, function () { dragging = false; });
    });
  })();

  /* ---------- controls ---------- */

  var DIALS = {
    reach: { min: 0.15, max: 0.6, step: 0.01, show: function (v) { return percent(v); } },
    use: { min: 0.12, max: 0.95, step: 0.01, show: function (v) { return percent(v); } },
    gain: { min: 1, max: 4, step: 0.05, show: function (v) { return number(v, 2) + '\u00d7'; } },
    alone: { min: 0, max: 1, step: 0.05, show: function (v) { return percent(v); } },
    new_tasks: { min: 0, max: 1, step: 0.05, show: function (v) { return percent(v); } },
    months: { min: 1, max: 36, step: 1, show: function (v) { return fill(T.months, { x: number(v, 0) }); } },
    capital_supply: { min: 1, max: 10, step: 0.5, show: function (v) { return number(v, 1); } },
    wage_rigidity: { min: 0, max: 0.9, step: 0.05, show: function (v) { return percent(v); } }
  };

  Object.keys(DIALS).forEach(function (key) {
    var d = DIALS[key], input = $('dial-' + key);
    input.min = d.min; input.max = d.max; input.step = d.step;
    input.addEventListener('input', function () {
      var pinned = {}, k;
      for (k in state.pinned) pinned[k] = state.pinned[k];
      pinned[key] = Number(input.value);
      set({ pinned: pinned });
    });
    input.addEventListener('change', function () { fineGrid = true; set({ pinned: state.pinned }); });
  });
  $('reset').addEventListener('click', function () { fineGrid = true; set({ pinned: {} }); });
  $('pace').addEventListener('input', function (e) { set({ pace: Number(e.target.value) }); });
  $('shared').addEventListener('input', function (e) { set({ shared: Number(e.target.value) / 100 }); });
  $('abroad').addEventListener('input', function (e) { set({ abroad: Number(e.target.value) / 100 }); });
  $('household').addEventListener('change', function (e) { set({ household: e.target.value }); });
  Array.prototype.forEach.call(document.querySelectorAll('.ticks button'), function (b) {
    b.addEventListener('click', function () {
      var patch = {};
      patch[b.dataset.control] = Number(b.value);
      set(patch);
    });
  });

  /* ---------- the country ---------- */

  function drawInputs() {
    var us = M.COUNTRIES.us, de = M.COUNTRIES.de;
    function row(key, value) { return [T.inputs[key][0], value(us), value(de), T.inputs[key][1]]; }
    table($('table-inputs'), T.inputs.head, [
      row('cognitive', function (c) { return percent(c.cal.shareC); }),
      row('labor_share', function (c) { return percent(c.cal.s_L); }),
      row('capital', function (c) { return number(c.cal.s_K / c.cal.r_bar, 1); }),
      row('jobless', function (c) { return percent(c.cal.U_bar, 1); }),
      row('separations', function (c) { return percent(c.cal.qAnnual); }),
      row('filling', function (c) { return percent(c.cal.piBar); }),
      row('switching', function (c) { return number(c.cal.mu_bar, 2); }),
      row('bottom50', function (c) { return percent(c.bottom50, 1); }),
      row('top10', function (c) { return percent(c.top10); })
    ]);
  }
  /* Everything that hangs on the country and on nothing else. The prose is switched by the style sheet. */
  function enter(country) {
    state.country = country;
    root.dataset.country = country;
    presets = published[country] || (published[country] = [0, 1, 2].map(function (p) { return M.run(p, {}, country); }));
    if (!household(state.household)) state.household = 'knowledge_low';
    $('household').textContent = '';
    households().forEach(function (h) {
      var o = document.createElement('option');
      o.value = h.key;
      o.textContent = nameOf(h.key).join(', ');
      $('household').appendChild(o);
    });
    choices.forEach(function (b) { b.setAttribute('aria-pressed', String(b.value === country)); });
    var other = $('other-language');
    other.href = other.getAttribute('href').split('?')[0] + '?country=' + country;
  }
  var choices = Array.prototype.slice.call(document.querySelectorAll('.choice button'));
  choices.forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.value === state.country) return;
      enter(b.value);
      fineGrid = true;
      set({ pinned: state.pinned });
      try { window.history.replaceState(null, '', '?country=' + b.value); } catch (e) { /* a local file */ }
    });
  });

  function paceName() {
    var i = Math.round(state.pace);
    if (Math.abs(state.pace - i) < EPS) return T.presets[PRESETS[i]];
    var low = Math.floor(state.pace);
    return fill(T.between, { a: T.presets[PRESETS[low]], b: T.presets[PRESETS[low + 1]] });
  }

  function syncControls() {
    $('pace').value = state.pace;
    $('pace').setAttribute('aria-valuetext', paceName());
    $('pace-out').textContent = paceName();
    $('shared').value = Math.round(100 * state.shared);
    $('shared').setAttribute('aria-valuetext', percent(state.shared));
    $('shared-out').textContent = percent(state.shared);
    $('abroad').value = Math.round(100 * state.abroad);
    $('abroad').setAttribute('aria-valuetext', percent(state.abroad));
    $('abroad-out').textContent = percent(state.abroad);
    $('household').value = state.household;
    Array.prototype.forEach.call(document.querySelectorAll('.ticks button'), function (b) {
      b.setAttribute('aria-pressed', String(Math.abs(state[b.dataset.control] - Number(b.value)) < EPS));
    });
    var s = M.scenarioAt(state.pace, state.pinned, state.country), dials = M.dialsOf(s.scenario, s.cal);
    Object.keys(DIALS).forEach(function (key) {
      var pinned = Object.prototype.hasOwnProperty.call(state.pinned, key);
      if (!pinned) $('dial-' + key).value = dials[key];
      $('dial-' + key).setAttribute('aria-valuetext', DIALS[key].show(dials[key]));
      $('dial-' + key + '-out').textContent = DIALS[key].show(dials[key]);
      $('dial-' + key).closest('.dial').classList.toggle('pinned', pinned);
    });
    $('reset').disabled = !Object.keys(state.pinned).length;
  }

  /* ---------- one pass ---------- */

  function attempt(pace, pinned) {
    try {
      var sim = M.run(pace, pinned, state.country);
      return { pace: pace, sim: sim, acc: M.accounts(sim) };
    } catch (e) {
      return { pace: pace, sim: null, acc: null };   // no equilibrium at these assumptions
    }
  }
  /* Coarse while a dial moves, fine once it rests, so that dragging stays smooth on a phone. */
  function computeGrid() {
    var steps = fineGrid ? 40 : 20;
    fineGrid = false;
    grid = [];
    for (var i = 0; i <= steps; i++) grid.push(attempt(2 * i / steps, state.pinned));
  }

  function writeSentences() {
    var s = current.sim.series, k = current.sim.last, acc = current.acc;
    $('readout').textContent = fill(level(s.lnY, k) >= 0 ? T.readout : T.readout_less, {
      gdp: percent(Math.abs(level(s.lnY, k)), 1),
      labor: percent(current.sim.cal.s_L * Math.exp(s.lnSL[k])),
      labor_before: percent(current.sim.cal.s_L),
      jobless: percent(rateC(s, k)),
      before: percent(rateC(s, 0))
    });
    $('pool').textContent = acc.pool <= 0.0005 ? T.pool_none : fill(T.pool, {
      pool: percent(acc.pool, 1), existing: percent(acc.pool_existing / acc.pool), fresh: percent(acc.pool_new / acc.pool)
    }) + (abroad() > 0 ? ' ' + fill(T.pool_abroad, {
      abroad: percent(abroad()), home: percent((1 - abroad()) * acc.pool, 1)
    }) : '');
  }

  function render() {
    syncControls();
    var next = attempt(state.pace, state.pinned);
    $('problem').hidden = !!next.sim;
    if (!next.sim) return;   // keep the last valid picture under the message
    current = next;
    writeSentences();
    drawPaths();
    drawHouseholds();
    drawMap();
  }

  var queued = false, stale = false;
  function set(patch) {
    for (var k in patch) state[k] = patch[k];
    if ('pinned' in patch) stale = true;
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(function () {
      queued = false;
      if (stale) { computeGrid(); stale = false; }
      render();
    });
  }

  var asked = /[?&]country=(us|de)\b/.exec(window.location.search);
  enter(asked ? asked[1] : state.country);
  drawInputs();
  computeGrid();
  render();
  var width = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === width) return;   // phones resize when the address bar moves
    width = window.innerWidth;
    set({});
  });
})();
