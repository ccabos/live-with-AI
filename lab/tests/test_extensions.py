"""The pace dial and the ownership account."""

import hashlib
import math
from pathlib import Path

import pytest
from econ_scenarios import EXTREME, MODEST, SCENARIOS, SUBSTANTIAL, readout, simulate
from extensions import (
    HOUSEHOLDS,
    WEALTH_MULTIPLE,
    WEALTH_SHARE,
    Household,
    accounts,
    break_even_share,
    income_change,
    scenario_at,
)
from extensions.ownership import POPULATION_SHARE, income
from extensions.pace import INTERPOLATED, YEARS_TO_2030

MODEL = Path(__file__).resolve().parents[1] / "model"
BY_KEY = {h.key: h for h in HOUSEHOLDS}


def run(pace, **pinned):
    return simulate(*scenario_at(pace, pinned))


def test_the_vendored_model_is_unchanged() -> None:
    """Extensions live beside the model. Whoever edits the copy has to say so in SHA256SUMS."""
    listed = {}
    for line in (MODEL / "SHA256SUMS").read_text().splitlines():
        digest, name = line.split()
        listed[name] = digest
    found = {
        f"econ_scenarios/{p.name}": hashlib.sha256(p.read_bytes()).hexdigest()
        for p in (MODEL / "econ_scenarios").glob("*.py")
    }
    assert found == listed


@pytest.mark.parametrize(
    ("pace", "scenario"), [(0, MODEST), (1, SUBSTANTIAL), (2, EXTREME)]
)
def test_whole_paces_are_the_papers_scenarios(pace, scenario) -> None:
    got, _ = scenario_at(pace)
    for name in INTERPOLATED:
        assert getattr(got, name) == getattr(scenario, name), name


def test_between_the_scenarios_every_parameter_lies_between() -> None:
    got, _ = scenario_at(1.5)
    for name in INTERPOLATED:
        lo, hi = sorted((getattr(SUBSTANTIAL, name), getattr(EXTREME, name)))
        assert lo <= getattr(got, name) <= hi, name


def test_pinned_dials_hold_at_every_pace() -> None:
    pinned = {"reach": 0.25, "gain": 1.5, "months": 12.0, "capital_supply": 1.0}
    for pace in (0.0, 0.7, 2.0):
        sc, cal = scenario_at(pace, pinned)
        assert sc.m_2030 == 0.25
        assert math.exp(sc.a_anchor + sc.g_a * YEARS_TO_2030) == pytest.approx(1.5)
        assert sc.mu == pytest.approx(0.17 * 3 / 12)
        assert cal.eps == 1.0
    with pytest.raises(ValueError, match="unknown dials"):
        scenario_at(1.0, {"reeach": 0.3})
    with pytest.raises(ValueError, match="pace"):
        scenario_at(2.5)


def test_wealth_shares_cover_everybody() -> None:
    assert sum(WEALTH_SHARE.values()) == pytest.approx(1.0)
    assert sum(POPULATION_SHARE.values()) == pytest.approx(1.0)


@pytest.mark.parametrize("name", SCENARIOS)
@pytest.mark.parametrize("shared", [0.0, 0.3, 1.0])
def test_household_incomes_add_up_to_the_economy(name, shared) -> None:
    """Everybody's income together is the model's labor income plus its net capital income,
    however the pool is shared: sharing moves income, it does not create any.
    """
    sim = simulate(SCENARIOS[name])
    acc = accounts(sim)
    workers = {
        ("C", True): acc.employed_C,
        ("N", True): acc.employed_N,
        ("C", False): 1.0 - acc.employed_C - acc.employed_N,
    }
    total = sum(
        count * POPULATION_SHARE[g] * income(acc, Household("", *who, WEALTH_MULTIPLE[g]), shared)
        for who, count in workers.items()
        for g in WEALTH_SHARE
    )
    row = readout(sim)
    capital_output = 0.4 / 0.115
    labor = 0.6 * (1 + row["labor_income"] / 100)
    capital = (
        row["net_return"] / 100 * capital_output * (1 + row["capital"] / 100)
    )
    assert total == pytest.approx(labor + capital, abs=1e-12)

    # Add depreciation back and it is GDP, up to the profit that sticky wages leave (at most
    # half a percent of GDP, Table A.1 note).
    depreciation = 0.05 * capital_output * (1 + row["capital"] / 100)
    assert total + depreciation == pytest.approx(1 + row["gdp"] / 100, abs=0.005)


def test_the_split_of_the_pool() -> None:
    """About 28 percent of the extreme pool is existing capital earning more, the rest is the
    return on capital that has to be built first. The size follows from Table 3: net return 8.3
    percent on a stock 56.3 percent larger, against 6.5 percent on K/Y = 0.4/0.115.
    """
    acc = accounts(simulate(EXTREME))
    from_table_3 = 0.4 / 0.115 * (0.083 * 1.563 - 0.065)
    assert acc.pool == pytest.approx(from_table_3, abs=0.004)
    assert acc.pool_existing / acc.pool == pytest.approx(0.28, abs=0.005)


def test_without_ai_gains_there_is_nothing_to_share() -> None:
    """At a tiny reach and use, nobody's income moves and the pool is empty."""
    acc = accounts(run(0.0, reach=0.1401, use=0.1001, gain=1.0001, new_tasks=1.0))
    assert abs(acc.pool) < 1e-3
    for household in HOUSEHOLDS:
        if household.employed:
            assert abs(income_change(acc, household, 0.5)) < 2e-3


def test_break_even_share_is_the_root() -> None:
    acc = accounts(simulate(EXTREME))
    low = BY_KEY["knowledge_low"]
    share = break_even_share(acc, low)
    assert share == pytest.approx(0.283, abs=5e-4)
    assert income_change(acc, low, share) == pytest.approx(0.0, abs=1e-12)
    assert break_even_share(acc, BY_KEY["manual_low"]) == 0.0
    assert break_even_share(acc, BY_KEY["knowledge_out"]) is None


def test_sharing_helps_those_below_average_wealth_and_only_them() -> None:
    acc = accounts(simulate(EXTREME))
    for household in HOUSEHOLDS:
        gain = income_change(acc, household, 1.0) - income_change(acc, household, 0.0)
        assert (gain > 0) == (household.wealth < 1.0), household.key
