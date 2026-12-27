"""Who receives the income the model produces: an accounting layer on top of its output.

The model says how much capital income there is in 2030. It does not say who gets it. This
module closes that gap with accounting only; nothing here feeds back into the model.

Everything is measured per member of the labor force, in units of no-AI GDP per member of the
labor force, so that amounts from different households can be added up.

    income = wage + wealth * (normal capital income + (1 - shared) * home) + shared * home
    home   = (1 - abroad) * pool

``pool`` is the capital income, net of depreciation, that exists in 2030 only because of AI.
``abroad`` is the part of it that goes to owners in other countries, on balance; nobody at home
can receive or share it. The paper's economy has no other countries, so it is zero unless the
reader sets it. ``shared`` is the part of the rest that everybody receives in equal amounts. What
remains goes to the owners of capital in proportion to what they own (``wealth``, a multiple of
the average).

Three things to know before quoting a number from here:

* Sharing is assumed to be free. If it worked through a tax that lowers the return to capital,
  less capital would be built and the pool would shrink. The model's capital supply is an
  exogenous schedule, so it cannot say by how much.
* Most of the pool is the return on capital that would not exist without AI (``pool_new``).
  Somebody has to save for it first. That sacrifice is not deducted from anybody's income.
* There are no taxes and no pensions. A household out of work has no wage at all, unless it is given
  a ``benefit``. Nobody is charged for that benefit.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from econ_scenarios import Simulation

# Shares of US household net worth, 2026 Q2, Federal Reserve, Distributional Financial Accounts,
# release of 18 September 2026 (FRED: WFRBSB50215, WFRBSN40188, WFRBSN09161, WFRBST01134).
# Read from search results on 2026-12-26, since neither fred.stlouisfed.org nor
# federalreserve.gov was reachable; the four shares add up to 100.0. The December release seems
# to revise the top share down to about 29 percent, which moves no household below by more than
# two points.
WEALTH_SHARE = {"bottom50": 0.023, "next40": 0.288, "next9": 0.364, "top1": 0.325}
POPULATION_SHARE = {"bottom50": 0.50, "next40": 0.40, "next9": 0.09, "top1": 0.01}
WEALTH_MULTIPLE = {k: WEALTH_SHARE[k] / POPULATION_SHARE[k] for k in WEALTH_SHARE}


@dataclass(frozen=True)
class Household:
    """One worker, the group they work in, whether they have a job, and what they own."""

    key: str
    group: str  # "C" cognitive occupations, "N" all others
    employed: bool
    wealth: float
    benefit: float = 0.0  # out of work: the part of the pay without AI that a benefit replaces


HOUSEHOLDS = (
    Household("knowledge_low", "C", True, WEALTH_MULTIPLE["bottom50"]),
    Household("knowledge_mid", "C", True, WEALTH_MULTIPLE["next40"]),
    Household("knowledge_out", "C", False, WEALTH_MULTIPLE["bottom50"]),
    Household("manual_low", "N", True, WEALTH_MULTIPLE["bottom50"]),
    Household("manual_mid", "N", True, WEALTH_MULTIPLE["next40"]),
    Household("owner", "C", True, WEALTH_MULTIPLE["top1"]),
)


@dataclass(frozen=True)
class Accounts:
    """The incomes of one date, per labor-force member, in no-AI GDP per labor-force member."""

    wage_0: float  # wage of an employed person without AI, the same in both groups
    wage_C: float
    wage_N: float
    capital_0: float  # net capital income without AI
    pool_existing: float  # what capital that exists anyway earns on top
    pool_new: float  # net return on the capital built because of AI
    employed_C: float
    employed_N: float

    @property
    def pool(self) -> float:
        """Net capital income that exists only because of AI."""
        return self.pool_existing + self.pool_new

    def wage(self, group: str) -> float:
        return {"C": self.wage_C, "N": self.wage_N}[group]


def accounts(sim: Simulation, t: float | None = None) -> Accounts:
    """Read the incomes at date ``t`` (the start of 2030 by default) off a simulation."""
    cal = sim.calibration
    k = sim.index(cal.t_read if t is None else t)
    s = sim.series
    capital_output = cal.s_K / cal.r_bar  # K/Y without AI, in years
    net_0 = cal.r_bar - cal.delta
    net = float(s["net_return"][k])
    stock = math.exp(s["lnK"][k])  # over the no-AI stock
    wage_0 = cal.s_L / (1.0 - cal.U_bar)
    return Accounts(
        wage_0=wage_0,
        wage_C=wage_0 * math.exp(s["lnW_C"][k]),
        wage_N=wage_0 * math.exp(s["lnW_N"][k]),
        capital_0=net_0 * capital_output,
        pool_existing=(net - net_0) * capital_output,
        pool_new=net * (stock - 1.0) * capital_output,
        employed_C=float(s["ell_C"][k]),
        employed_N=float(s["ell_N"][k]),
    )


def income(acc: Accounts, household: Household, shared: float, abroad: float = 0.0) -> float:
    """Income of a household when ``abroad`` of the pool leaves the country and the part ``shared``
    of the rest goes to everybody equally.
    """
    home = (1.0 - abroad) * acc.pool
    work = acc.wage(household.group) if household.employed else household.benefit * acc.wage_0
    owned = household.wealth * (acc.capital_0 + (1.0 - shared) * home)
    return work + owned + shared * home


def income_change(
    acc: Accounts, household: Household, shared: float, abroad: float = 0.0
) -> float:
    """Relative change against the same household, in work, on the path without AI."""
    before = acc.wage_0 + household.wealth * acc.capital_0
    return income(acc, household, shared, abroad) / before - 1.0


def break_even_share(acc: Accounts, household: Household, abroad: float = 0.0) -> float | None:
    """The part of the pool at home that has to be shared for the household to lose nothing.

    0.0 if it loses nothing even without sharing, ``None`` if no sharing is enough. Income is
    linear in ``shared``, so the root is exact.
    """
    at_none = income_change(acc, household, 0.0, abroad)
    at_all = income_change(acc, household, 1.0, abroad)
    if at_none >= 0.0:
        return 0.0
    if at_all < 0.0:
        return None
    return at_none / (at_none - at_all)
