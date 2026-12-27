/*
 * The model, once more, in the reader's browser.
 *
 * A port of lab/model/econ_scenarios (Alan Lujan's reproduction of Korinek, Jones, Sacher,
 * Cotter and McCrory 2026, "Economic Scenarios for Transformative AI"; MIT License,
 * Copyright (c) 2026 Alan Lujan, see lab/model/LICENSE) and of lab/extensions. The Python code
 * is the reference: lab/tests/test_web.py runs both and compares every series in every month.
 * Only what the page needs is ported: the exact rows, no extra worker assets, no freeze.
 */
var AbundanceModel = (function () {
  'use strict';

  /* Values that differ between the countries; everything else is common. See extensions/countries.py. */
  function calibration(c) {
    return {
      sigma: 0.5, s_L: c.s_L, s_K: 1 - c.s_L, shareC: c.shareC, sepRel: c.sepRel,
      eps: 3.0, r_bar: c.r_bar, delta: c.delta,
      t0: 2024.0, tAnchor: 2026.5, tRead: 2030.0, months: 12,
      lam: 1.0, g_A: c.g_A, g: c.g_A / c.s_L, n: c.n, oneMinusPhiR: c.s_L * 3.1 + 1.0,
      iota: 1.27, piBar: c.piBar, qAnnual: c.qAnnual, qT: 0.06 / 0.11,
      U_bar: c.U_bar, mu_bar: c.mu_bar, xi: 0.5,
      mAnchor: 0.14, dAnchor: 0.10, mCeiling: c.shareC, dCeiling: 1.0
    };
  }

  var US = (function () {
    var employed = [101942.0, 61551.0], unemployed = [3158.0, 3372.0];
    var hazard = [0.008358559570558328, 0.01837914561784245];
    var shareC = employed[0] / (employed[0] + employed[1]);
    var mean = shareC * hazard[0] + (1 - shareC) * hazard[1];
    var pool = unemployed[0] + unemployed[1];
    return calibration({
      s_L: 0.6, shareC: shareC, sepRel: [hazard[0] / mean, hazard[1] / mean],
      r_bar: 0.115, delta: 0.05, g_A: 0.01, n: 0.0033, piBar: 0.65, qAnnual: 0.11,
      U_bar: pool / (employed[0] + employed[1] + pool), mu_bar: 0.17
    });
  })();

  var DE = calibration({
    s_L: 0.593, shareC: 0.667, sepRel: [0.829, 1.343], r_bar: 0.1124, delta: 0.056,
    g_A: 0.0049, n: -0.0074, piBar: 0.52, qAnnual: 0.059, U_bar: 0.03845, mu_bar: 0.164
  });

  /* ---------- scenario paths ---------- */

  function slope(anchor, value, ceiling, years) {
    if (value === anchor) return 0;
    if (!(anchor > 0 && value > anchor && value < ceiling)) {
      throw new RangeError('path needs 0 < anchor < 2030 value < ceiling');
    }
    return Math.log(((ceiling - anchor) / anchor) * (value / (ceiling - value))) / years;
  }

  function logistic(anchor, ceiling, kappa, tAnchor) {
    if (!(kappa > 0 && anchor > 0 && anchor < ceiling)) return function () { return anchor; };
    var midpoint = tAnchor + Math.log(ceiling / anchor - 1) / kappa;
    return function (t) { return ceiling / (1 + Math.exp(-kappa * (t - midpoint))); };
  }

  function paths(sc, cal) {
    var years = cal.tRead - cal.tAnchor;
    var m = logistic(cal.mAnchor, cal.mCeiling, slope(cal.mAnchor, sc.m_2030, cal.mCeiling, years), cal.tAnchor);
    var d = logistic(cal.dAnchor, cal.dCeiling, slope(cal.dAnchor, sc.d_2030, cal.dCeiling, years), cal.tAnchor);
    return function (t) {
      return { m: m(t), d: d(t), a: sc.a_anchor + sc.g_a * (t - cal.tAnchor), psi: sc.psi, rho: sc.rho };
    };
  }

  /* ---------- production ---------- */

  function bisect(f, lo, hi, n) {
    var fLo = f(lo), mid, fMid, i;
    if ((fLo > 0) === (f(hi) > 0)) throw new RangeError('no root in the bracket');
    for (i = 0; i < n; i++) {
      mid = 0.5 * (lo + hi);
      if (mid === lo || mid === hi) break;
      fMid = f(mid);
      if ((fMid > 0) === (fLo > 0)) { lo = mid; fLo = fMid; } else { hi = mid; }
    }
    return 0.5 * (lo + hi);
  }

  function displaced(x, cal) {
    return x.m * x.d * (1 - x.rho * x.psi - (1 - x.psi) * Math.exp(-(1 - cal.sigma) * x.a));
  }
  function capitalMass(x, cal) {
    return cal.s_K + cal.s_L * x.psi * x.m * x.d * (Math.exp(-(1 - cal.sigma) * x.a) - x.rho);
  }
  function rentalRoot(demand, cal) {
    if (cal.eps === Infinity) return 0;
    return bisect(function (r) { return demand(r) - cal.eps * r; }, -4, 4, 100);
  }

  function closedForm(x, dlnA, dlnr, cal) {
    var one = 1 - cal.sigma;
    var sK = capitalMass(x, cal) * Math.exp(one * dlnr), sL = 1 - sK;
    if (sL <= 0) return { lnK: -Infinity };
    var lnSL = Math.log(sL / cal.s_L);
    var lnW = (lnSL - Math.log(1 - displaced(x, cal))) / one + dlnA;
    var lnYL = lnW - lnSL;
    return { dlnr: dlnr, lnSL: lnSL, lnW: lnW, lnYL: lnYL, lnK: Math.log(sK / cal.s_K) + lnYL - dlnr };
  }

  function potential(x, dlnA, cal) {
    return closedForm(x, dlnA, rentalRoot(function (r) { return closedForm(x, dlnA, r, cal).lnK; }, cal), cal);
  }

  function tfp(x, dlnA, cal) {
    var one = 1 - cal.sigma;
    var labor = 1 - x.m * x.d * (1 - Math.exp(-one * x.a));
    return -Math.log(cal.s_K + cal.s_L * labor * Math.exp(-one * dlnA)) / one;
  }

  /* System (39) at given employment of both groups. */
  function actualEconomy(x, dlnA, ell, ell0, cal) {
    var sigma = cal.sigma, one = 1 - sigma;
    var lamC = cal.shareC - displaced(x, cal), B = capitalMass(x, cal);
    var sN = cal.s_L * (1 - cal.shareC);
    var baseC = (Math.log(lamC / cal.shareC) - Math.log(ell[0] / ell0[0])) / sigma;
    var baseN = -Math.log(ell[1] / ell0[1]) / sigma;
    var weight = cal.s_L * lamC * Math.exp(one * baseC) + sN * Math.exp(one * baseN);
    function solve(r) {
      var sL = 1 - B * Math.exp(one * r);
      if (sL <= 0) return { lnK: -Infinity };
      var y = sigma / one * Math.log(sL / weight);
      return { lnK: Math.log((1 - sL) / cal.s_K) + y + dlnA - r, y: y, sL: sL };
    }
    var dlnr = rentalRoot(function (r) { return solve(r).lnK; }, cal), z = solve(dlnr);
    return {
      lnW_C: z.y / sigma + baseC + dlnA, lnW_N: z.y / sigma + baseN + dlnA,
      dlnr: dlnr, lnY: z.y + dlnA, lnK: z.lnK, lnSL: Math.log(z.sL / cal.s_L)
    };
  }

  /* System (39) solved for cognitive employment at the cognitive wage paid. */
  function demandAtWage(x, dlnA, lnW_C, ellN, ell0, cal) {
    var sigma = cal.sigma, one = 1 - sigma;
    var lamC = cal.shareC - displaced(x, cal), B = capitalMass(x, cal);
    var sN = cal.s_L * (1 - cal.shareC), omegaC = lnW_C - dlnA;
    var termC = cal.s_L * lamC * Math.exp(one * omegaC), lnRelN = Math.log(ellN / ell0[1]);
    function solve(r) {
      var sL = 1 - B * Math.exp(one * r), rest = sL - termC;
      if (rest <= 0) return { lnK: -Infinity };
      var y = sigma * (Math.log(rest / sN) / one) + lnRelN;
      return { lnK: Math.log((1 - sL) / cal.s_K) + y + dlnA - r, y: y };
    }
    var z = solve(rentalRoot(function (r) { return solve(r).lnK; }, cal));
    return ell0[0] * (lamC / cal.shareC) * Math.exp(z.y - sigma * omegaC);
  }

  /* ---------- labor market ---------- */

  function hires(chi, search, openings, iota) {
    var lo = Math.min(search, openings), hi = Math.max(search, openings);
    if (lo <= 0) return 0;
    return chi * lo / Math.pow(1 + Math.pow(lo / hi, iota), 1 / iota);
  }
  function fillingAtRest(chi, perSearch, iota) {
    return chi * Math.pow(1 - Math.pow(perSearch / chi, iota), 1 / iota);
  }
  function finding(H, S, mu) {
    var c = S[0] > 0 ? H[0] / S[0] : 0, n = S[1] > 0 ? H[1] / S[1] : 0;
    return [c + mu * n, mu * c + n];
  }
  function rate(fraction) { return -Math.log1p(-fraction); }

  function quitFractions(cal) {
    var monthly = cal.qAnnual / cal.months;
    return {
      x: cal.sepRel.map(function (r) { return (1 - cal.qT) * monthly * r; }),
      t: cal.sepRel.map(function (r) { return cal.qT * monthly * r; })
    };
  }

  function steadyState(cal) {
    var w = [cal.shareC, 1 - cal.shareC], q = quitFractions(cal);
    var ell0 = [w[0] * (1 - cal.U_bar), w[1] * (1 - cal.U_bar)];
    var H = [rate(q.x[0] + q.t[0]) * ell0[0], rate(q.x[1] + q.t[1]) * ell0[1]];
    function search(U) { return [U[0] + cal.mu_bar * U[1], cal.mu_bar * U[0] + U[1]]; }
    var share = bisect(function (s) {
      var U = [s * cal.U_bar, (1 - s) * cal.U_bar];
      return finding(H, search(U), cal.mu_bar)[0] * U[0] - H[0];
    }, 0, 1, 200);
    var U = [share * cal.U_bar, cal.U_bar - share * cal.U_bar], S = search(U);
    var per = [H[0] / S[0], H[1] / S[1]];
    function filling(chi) {
      return w[0] * fillingAtRest(chi, per[0], cal.iota) + w[1] * fillingAtRest(chi, per[1], cal.iota);
    }
    var lo = Math.max(per[0], per[1]), hi = Math.max(1, 2 * lo);
    while (filling(hi) < cal.piBar) hi *= 2;
    var chi = Math.min(1, bisect(function (c) { return filling(c) - cal.piBar; }, lo, hi, 200));
    return {
      ell0: ell0, U: U, f: finding(H, S, cal.mu_bar), chi: chi,
      piBar: [fillingAtRest(chi, per[0], cal.iota), fillingAtRest(chi, per[1], cal.iota)]
    };
  }

  /* ---------- the monthly recursion ---------- */

  var SERIES = ['t', 'm', 'd', 'a', 'dlnA', 'lnTFP', 'ell_C', 'ell_N', 'U_C', 'U_N', 'lnY', 'lnW_C',
    'lnW_N', 'lnW_avg', 'dlnr', 'lnK', 'lnSL', 'net_return', 'q_C', 'q_N', 'D_C', 'v_C', 'v_N',
    'H_C', 'H_N', 'f_C', 'f_N'];

  function simulate(sc, cal) {
    var ss = steadyState(cal), at = paths(sc, cal), quits = quitFractions(cal);
    var h = 1 / cal.months, last = Math.round((cal.tRead - cal.t0) * cal.months);
    var xiMonth = Math.pow(cal.xi, h), mu = sc.mu, theta = sc.theta_H;
    var ell = ss.ell0.slice(), U = ss.U.slice(), fPrev = ss.f.slice(), wageGap = 0, dlnA = 0;
    var out = {}, k;
    SERIES.forEach(function (name) { out[name] = []; });

    function targets(x) {
      var n = ss.ell0[1] * Math.exp(-Math.log(1 - displaced(x, cal)));
      return [ss.ell0[0] + ss.ell0[1] - n, n];
    }

    for (k = 0; k <= last; k++) {
      var t = cal.t0 + k * h, x = at(t), next = targets(at(cal.t0 + (k + 1) * h));
      var shortN = Math.max(0, Math.log(next[1]) - Math.log(ell[1]));
      var pot = potential(x, dlnA, cal);
      var attached = ell[0] + Math.max(0, U[0] - ss.U[0]);
      var clear = actualEconomy(x, dlnA, [attached, ell[1]], ss.ell0, cal);
      wageGap = xiMonth * wageGap + (1 - xiMonth) * (clear.lnW_C - pot.lnW);
      var lnW_C = pot.lnW + wageGap;
      var demand = demandAtWage(x, dlnA, lnW_C, ell[1], ss.ell0, cal);
      if (!(demand >= 0)) throw new RangeError('cognitive demand is infeasible');
      var excess = Math.max(0, ell[0] - demand), gap = Math.max(0, demand - ell[0]);
      var q = [0, 1].map(function (o) { return rate(quits.x[o] + quits.t[o] * fPrev[o] / ss.f[o]); });
      var D = Math.max(0, excess - q[0] * ell[0]);
      var vC = (Math.max(0, q[0] * ell[0] - excess) + theta * gap) / ss.piBar[0];
      var vN = (q[1] + theta * shortN) * ell[1] / ss.piBar[1];
      var S = [U[0] + mu * U[1], mu * U[0] + U[1]];
      var H = [hires(ss.chi, S[0], vC, cal.iota), hires(ss.chi, S[1], vN, cal.iota)];
      var f = finding(H, S, mu);
      var act = actualEconomy(x, dlnA, ell, ss.ell0, cal);
      var row = {
        t: t, m: x.m, d: x.d, a: x.a, dlnA: dlnA, lnTFP: tfp(x, dlnA, cal),
        ell_C: ell[0], ell_N: ell[1], U_C: U[0], U_N: U[1],
        lnY: act.lnY, lnW_C: lnW_C, lnW_N: act.lnW_N,
        lnW_avg: Math.log((Math.exp(lnW_C) * ell[0] + Math.exp(act.lnW_N) * ell[1]) / (ell[0] + ell[1])),
        dlnr: act.dlnr, lnK: act.lnK, lnSL: act.lnSL,
        net_return: cal.r_bar * Math.exp(act.dlnr) - cal.delta,
        q_C: q[0], q_N: q[1], D_C: D, v_C: vC, v_N: vN, H_C: H[0], H_N: H[1], f_C: f[0], f_N: f[1]
      };
      SERIES.forEach(function (name) { out[name].push(row[name]); });

      var ellNext = [(1 - q[0]) * ell[0] - D + H[0], (1 - q[1]) * ell[1] + H[1]];
      var UNext = [U[0] + q[0] * ell[0] + D - f[0] * U[0], U[1] + q[1] * ell[1] - f[1] * U[1]];
      if (Math.min(ellNext[0], ellNext[1], UNext[0], UNext[1]) < 0) {
        throw new RangeError('a stock turns negative');
      }
      dlnA += h * cal.g * (Math.exp(cal.lam * act.lnY - cal.oneMinusPhiR * dlnA) - 1);
      ell = ellNext; U = UNext; fPrev = f;
    }
    return { cal: cal, scenario: sc, series: out, last: last };
  }

  /* ---------- extensions/pace.py ---------- */

  var POINTS = [
    { m_2030: 0.2, d_2030: 0.2, a_anchor: 0.30, g_a: 0.0, psi: 0.50, rho: 0.50, mu: 0.17, theta_H: 0.10 },
    { m_2030: 0.3, d_2030: 0.4, a_anchor: 0.35, g_a: 0.028, psi: 0.75, rho: 0.25, mu: 0.08, theta_H: 0.25 },
    { m_2030: 0.5, d_2030: 0.6, a_anchor: 0.45, g_a: 0.10, psi: 0.90, rho: 0.0, mu: 0.04, theta_H: 0.50 }
  ];
  var YEARS = US.tRead - US.tAnchor;

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function scenarioAt(pace, pinned, country) {
    var normal = COUNTRIES[country || 'us'].cal;
    var p = pinned || {}, lower = Math.min(1, Math.floor(pace)), w = pace - lower;
    var sc = {}, cal = {}, k;
    for (k in POINTS[0]) sc[k] = (1 - w) * POINTS[lower][k] + w * POINTS[lower + 1][k];
    for (k in normal) cal[k] = normal[k];
    sc.mu *= cal.mu_bar / US.mu_bar;   // the same number of months in every country
    if (has(p, 'reach')) sc.m_2030 = p.reach;
    if (has(p, 'use')) sc.d_2030 = p.use;
    if (has(p, 'gain')) {
      var a = Math.log(p.gain);
      sc.a_anchor = Math.min(sc.a_anchor, a);
      sc.g_a = (a - sc.a_anchor) / YEARS;
    }
    if (has(p, 'alone')) sc.psi = p.alone;
    if (has(p, 'new_tasks')) sc.rho = p.new_tasks;
    if (has(p, 'months')) sc.mu = Math.min(1, cal.mu_bar * 3 / p.months);
    if (has(p, 'capital_supply')) cal.eps = p.capital_supply;
    if (has(p, 'wage_rigidity')) cal.xi = p.wage_rigidity;
    return { scenario: sc, cal: cal };
  }

  /* The eight dials as the page shows them, for the scenario a run actually used. */
  function dialsOf(sc, cal) {
    return {
      reach: sc.m_2030, use: sc.d_2030, gain: Math.exp(sc.a_anchor + sc.g_a * YEARS),
      alone: sc.psi, new_tasks: sc.rho, months: cal.mu_bar * 3 / sc.mu,
      capital_supply: cal.eps, wage_rigidity: cal.xi
    };
  }

  function run(pace, pinned, country) {
    var s = scenarioAt(pace, pinned, country);
    return simulate(s.scenario, s.cal);
  }

  /* ---------- extensions/ownership.py ---------- */

  /* Shares of household net worth over shares of households, poorest group first. */
  function owns(shares, people) {
    return shares.map(function (v, i) { return v / people[i]; });
  }
  var OWNS_US = owns([0.023, 0.288, 0.364, 0.325], [0.50, 0.40, 0.09, 0.01]);
  var OWNS_DE = owns([0.0219, 1 - 0.0219 - 0.5971, 0.5971 - 0.4620, 0.4620], [0.50, 0.40, 0.05, 0.05]);

  function person(key, group, employed, wealth, benefit) {
    return { key: key, group: group, employed: employed, wealth: wealth, benefit: benefit || 0 };
  }
  var COUNTRIES = {
    us: {
      cal: US, bottom50: 0.023, top10: 0.364 + 0.325,
      households: [
        person('knowledge_low', 'C', true, OWNS_US[0]),
        person('knowledge_mid', 'C', true, OWNS_US[1]),
        person('knowledge_out', 'C', false, OWNS_US[0]),
        person('manual_low', 'N', true, OWNS_US[0]),
        person('manual_mid', 'N', true, OWNS_US[1]),
        person('owner', 'C', true, OWNS_US[3])
      ]
    },
    de: {
      cal: DE, bottom50: 0.0219, top10: 0.5971,
      households: [
        person('knowledge_low', 'C', true, OWNS_DE[0]),
        person('knowledge_mid', 'C', true, OWNS_DE[1]),
        person('knowledge_benefit', 'C', false, OWNS_DE[0], 0.60),
        person('knowledge_out', 'C', false, OWNS_DE[0]),
        person('manual_low', 'N', true, OWNS_DE[0]),
        person('manual_mid', 'N', true, OWNS_DE[1]),
        person('owner', 'C', true, OWNS_DE[3])
      ]
    }
  };

  function accounts(sim) {
    var s = sim.series, k = sim.last, cal = sim.cal;
    var capitalOutput = cal.s_K / cal.r_bar, net0 = cal.r_bar - cal.delta, net = s.net_return[k];
    var wage0 = cal.s_L / (1 - cal.U_bar);
    var acc = {
      wage_0: wage0, wage_C: wage0 * Math.exp(s.lnW_C[k]), wage_N: wage0 * Math.exp(s.lnW_N[k]),
      capital_0: net0 * capitalOutput,
      pool_existing: (net - net0) * capitalOutput,
      pool_new: net * (Math.exp(s.lnK[k]) - 1) * capitalOutput
    };
    acc.pool = acc.pool_existing + acc.pool_new;
    return acc;
  }

  /* abroad: the part of the pool that leaves the country; shared: the part of the rest that all share. */
  function incomeChange(acc, hh, shared, abroad) {
    var home = (1 - (abroad || 0)) * acc.pool;
    var work = hh.employed ? (hh.group === 'C' ? acc.wage_C : acc.wage_N) : hh.benefit * acc.wage_0;
    var owned = hh.wealth * (acc.capital_0 + (1 - shared) * home);
    return (work + owned + shared * home) / (acc.wage_0 + hh.wealth * acc.capital_0) - 1;
  }

  /* 0 if the household loses nothing even without sharing, null if no sharing is enough. */
  function breakEvenShare(acc, hh, abroad) {
    var none = incomeChange(acc, hh, 0, abroad), all = incomeChange(acc, hh, 1, abroad);
    if (none >= 0) return 0;
    if (all < 0) return null;
    return none / (none - all);
  }

  return {
    SERIES: SERIES, COUNTRIES: COUNTRIES, run: run, scenarioAt: scenarioAt, simulate: simulate,
    dialsOf: dialsOf, accounts: accounts, incomeChange: incomeChange, breakEvenShare: breakEvenShare
  };
})();
if (typeof module !== 'undefined') module.exports = AbundanceModel;
