/* Runs the browser model on the cases read from stdin; called by lab/tests/test_web.py. */
var model = require('./model.js');
var cases = JSON.parse(require('fs').readFileSync(0, 'utf8'));
var results = cases.map(function (c) {
  var sim;
  try { sim = model.run(c.pace, c.pinned, c.country); } catch (e) { return { error: e.message }; }
  var acc = model.accounts(sim);
  return {
    series: sim.series,
    accounts: acc,
    cal: sim.cal,
    dials: model.dialsOf(sim.scenario, sim.cal),
    households: model.COUNTRIES[c.country].households.map(function (h) {
      return {
        key: h.key, wealth: h.wealth, breakEven: model.breakEvenShare(acc, h, c.abroad),
        change: c.shared.map(function (s) { return model.incomeChange(acc, h, s, c.abroad); })
      };
    })
  };
});
process.stdout.write(JSON.stringify(results));
