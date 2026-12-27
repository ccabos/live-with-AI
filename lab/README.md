# lab: the model behind *The Paradox of Abundance*

This directory calculates what the pages [`abundance.html`](../abundance.html) and
[`abundance.de.html`](../abundance.de.html) show: what AI could do to output, wages and jobs in the
United States by 2030, and who would receive the gain.

The essay names two variables that select the future: how fast capability climbs, and who controls
it. A published model covers the first. It says nothing about the second, so we add an account of
who receives the income.

| Part | What it is | Whose |
|---|---|---|
| `model/` | The monthly model of Korinek, Jones, Sacher, Cotter and McCrory (2026) in Python | Alan Lujan's reproduction, copied unchanged; see [`model/SOURCE.md`](model/SOURCE.md) |
| `extensions/pace.py` | One dial through the three published scenarios, and single assumptions that can be pinned | ours |
| `extensions/ownership.py` | Who receives the capital income that exists only because of AI | ours |
| `web/` | The same calculation in JavaScript, and the text and drawing code of the pages | ours, `model.js` is a port of the above |
| `tests/` | See below | ours, except `tests/upstream/` |

## Run it

Python 3.13 or later; the page tests also need Node.js.

```sh
python3 -m pip install -r lab/requirements.txt
cd lab && python3 -m pytest     # a few seconds
python3 build.py                # writes the two pages in the repository root
```

Edit `web/page.en.html`, `web/page.de.html`, `web/app.js`, `web/model.js` or `web/style.css`, never the
built pages, then run `build.py`. A test fails if the built pages are out of date.

To calculate something yourself, from `lab/`:

```python
import sys; sys.path.insert(0, "model")
from econ_scenarios import readout, simulate
from extensions import HOUSEHOLDS, accounts, income_change, scenario_at

sim = simulate(*scenario_at(2.0, {"capital_supply": 1.0}))   # extreme pace, scarce capital
print(readout(sim)["wage_avg"])                              # -9.2: average pay falls
print(income_change(accounts(sim), HOUSEHOLDS[0], shared=0.5))
```

## What the tests establish

- `test_published.py`: the model gives every number of the paper's Tables 3, 5 and 6 to the printed
  digit (the "No AI" column aside, which is the starting point).
- `test_extensions.py`: the pace dial returns the paper's scenarios exactly at 0, 1 and 2; the incomes
  of all households add up to the economy, however the pool is shared; the copied model is unchanged.
- `test_web.py`: the JavaScript model agrees with the Python model in every series and month to 1e-11
  on 18 settings; both pages are current, say the same things and load nothing from elsewhere.

They show that the code does what the paper describes. They do not show that its assumptions
are right.

## What to keep in mind

- **Scenarios, not forecasts.** The values that set the three scenarios apart are assumptions.
  Between them we interpolate in a straight line; that is ours, not the paper's.
- **United States, two groups of occupations, no robotics, ends in 2030.** Teachers and registered
  nurses are in the "cognitive" group.
- **Ownership is accounting.** Nothing in `ownership.py` feeds back into the model. If sharing made
  investment less attractive, there would be less to share, and the model cannot say how much.
- **Most of the pool is the return on capital that has to be built first** (72 percent in the extreme
  scenario). What people give up to pay for it is not deducted.
- **Every dollar of wealth earns the same.** A house does not pay a dividend on data centers, so the
  gain of households whose wealth is mostly their home is probably too high.
- **No taxes, benefits or pensions.** A household without a job has no wage at all.
- **Wealth shares** are the Federal Reserve's for 2026 Q2 as released on 18 September 2026. They were read
  from search results, because the Fed's own pages could not be reached; the four shares add up to
  100.0. Check them against the source before quoting them.
- **Conflict of interest.** The paper comes from an institute of Anthropic, a company that sells AI.
