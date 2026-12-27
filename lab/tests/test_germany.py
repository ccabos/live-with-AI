"""Germany: the calibration follows from the published numbers, and the model runs on it.

There are no published results of this model for Germany. These tests check the arithmetic and the
accounts, not the answer.
"""

from dataclasses import replace

import pytest
from econ_scenarios import simulate
from extensions import GERMANY, US, accounts, break_even_share, income_change, scenario_at
from extensions.countries import (
    EMPLOYED_COGNITIVE,
    GERMAN_CALIBRATION,
    SOURCES,
    SWITCHES,
    TAKEN_OVER,
    german_values,
)
from extensions.ownership import Household, income

PACES = (0.0, 1.0, 2.0)
DIGITS = {
    "s_L": 3, "share_C": 3, "sep_C": 3, "sep_N": 3, "r_bar": 4, "delta": 3, "g_A": 4, "n": 4,
    "iota_R": 3, "pi_bar_mean": 2, "q_bar_annual": 3, "U_bar": 5, "mu_bar": 3,
}  # fmt: skip


def used(name):
    cal = GERMAN_CALIBRATION
    return {"sep_C": cal.sep_rel[0], "sep_N": cal.sep_rel[1]}.get(name, getattr(cal, name, None))


def test_the_calibration_is_the_rounded_statistics() -> None:
    values = german_values()
    for name, digits in DIGITS.items():
        assert used(name) == round(values[name], digits), name
    assert set(values) == set(DIGITS)


def test_the_american_values_follow_from_the_same_formulas() -> None:
    """The two definitions that are easiest to get wrong, applied to the paper's own inputs: 19 and
    11 percent of job-finders change group; 4.0 percent of vacancies filled per working day.
    """
    assert ((19 / 81) * (11 / 89)) ** 0.5 == pytest.approx(US.calibration.mu_bar, abs=0.005)
    assert 1 - (1 - 0.040) ** 26 == pytest.approx(US.calibration.pi_bar_mean, abs=0.005)
    movers = SWITCHES["CN"] + SWITCHES["NC"]
    assert movers / sum(SWITCHES.values()) == pytest.approx(1 / 7, abs=0.003)


def test_what_is_not_german_is_the_papers() -> None:
    for name in TAKEN_OVER:
        assert getattr(GERMAN_CALIBRATION, name) == getattr(US.calibration, name), name
    for pace in PACES:
        (de, _), (us, _) = scenario_at(pace, country=GERMANY), scenario_at(pace)
        assert replace(de, mu=us.mu) == us
        assert de.mu / GERMANY.calibration.mu_bar == pytest.approx(us.mu / US.calibration.mu_bar)


def test_labor_force_growth_moves_nothing_shown() -> None:
    """Results are relative to a path without AI that has the same labor force, so the shrinking
    German labor force does not appear in them. The page says so.
    """
    sc, cal = scenario_at(2.0, country=GERMANY)
    a, b = simulate(sc, cal), simulate(sc, replace(cal, n=0.0033))
    for name in ("lnY", "lnW_C", "lnW_N", "ell_C", "ell_N", "U_C", "net_return", "lnK"):
        assert max(abs(x - y) for x, y in zip(a[name], b[name], strict=True)) < 1e-12, name


def test_wealth_shares_cover_everybody() -> None:
    for country in (US, GERMANY):
        assert sum(country.wealth_share.values()) == pytest.approx(1.0)
        assert sum(country.population_share.values()) == pytest.approx(1.0)
        assert set(country.wealth_share) == set(country.population_share)


@pytest.mark.parametrize("pace", PACES)
@pytest.mark.parametrize("abroad", [0.0, 0.4])
def test_household_incomes_add_up(pace, abroad) -> None:
    """All incomes at home are labor income plus net capital income, less what goes abroad."""
    sim = simulate(*scenario_at(pace, country=GERMANY))
    acc, cal = accounts(sim), GERMANY.calibration
    workers = {
        ("C", True): acc.employed_C,
        ("N", True): acc.employed_N,
        ("C", False): 1.0 - acc.employed_C - acc.employed_N,
    }
    for shared in (0.0, 0.3, 1.0):
        total = sum(
            count * people * income(acc, Household("", *who, GERMANY.wealth_multiple[g]), shared, abroad)
            for who, count in workers.items()
            for g, people in GERMANY.population_share.items()
        )
        labor = acc.employed_C * acc.wage_C + acc.employed_N * acc.wage_N
        assert total == pytest.approx(labor + acc.capital_0 + (1 - abroad) * acc.pool, abs=1e-12)
    assert acc.capital_0 == pytest.approx(1 - cal.s_L - cal.delta * cal.s_K / cal.r_bar)


def test_the_benefit_lasts_for_the_first_year_only_and_replaces_sixty_percent() -> None:
    acc = accounts(simulate(*scenario_at(2.0, country=GERMANY)))
    first, later = GERMANY.household("knowledge_benefit"), GERMANY.household("knowledge_out")
    assert replace(first, key="", benefit=0.0) == replace(later, key="")
    assert income(acc, first, 0.0) - income(acc, later, 0.0) == pytest.approx(0.6 * acc.wage_0)


def test_what_goes_abroad_cannot_be_shared() -> None:
    acc = accounts(simulate(*scenario_at(2.0, country=GERMANY)))
    low = GERMANY.household("knowledge_low")
    assert break_even_share(acc, low, 0.0) < break_even_share(acc, low, 0.5) < 1.0
    assert break_even_share(acc, low, 1.0) is None
    assert income_change(acc, low, 0.0, 1.0) == income_change(acc, low, 1.0, 1.0)


def test_every_source_is_named() -> None:
    assert all(SOURCES.values())
    assert set(EMPLOYED_COGNITIVE) == {"1", "2", "3", "4", "52"}
