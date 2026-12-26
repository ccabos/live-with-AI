/* Runs the browser model on the cases read from stdin; called by lab/tests/test_web.py. */
var model = require('./model.js');
var cases = JSON.parse(require('fs').readFileSync(0, 'utf8'));
var results = cases.map(function (c) {
  var sim;
  try { sim = model.run(c.pace, c.pinned); } catch (e) { return { error: e.message }; }
  var acc = model.accounts(sim);
  return {
    series: sim.series,
    accounts: acc,
    dials: model.dialsOf(sim.scenario, sim.cal),
    households: model.HOUSEHOLDS.map(function (h) {
      return {
        key: h.key, wealth: h.wealth, breakEven: model.breakEvenShare(acc, h),
        change: c.shared.map(function (s) { return model.incomeChange(acc, h, s); })
      };
    })
  };
});
process.stdout.write(JSON.stringify(results));
