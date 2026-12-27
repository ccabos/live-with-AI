"""The two countries the pages show: the paper's United States, and Germany calibrated by us.

The model is the paper's. A country is a set of normal-times numbers put into it: how many people
work in which occupations, what part of income goes to labor, how often people lose and find jobs,
and who owns the wealth. For Germany those numbers come from official statistics (``SOURCES``) and
are defined the way the paper defines the American ones, as closely as the statistics allow.

What is NOT German:

* everything that sets the three scenarios apart: how far AI reaches, how much it is used, how much
  it speeds work up, what it automates. The scenarios are assumptions about a technology, and we
  keep them the same. If Germany adopts AI more slowly, move the pace dial.
* the values in ``TAKEN_OVER``, for which we found no German estimate.

Nobody has published results of this model for Germany, so there is nothing to check ours against.
The American side is checked against the paper.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from econ_scenarios import Calibration

from .ownership import (
    HOUSEHOLDS,
    POPULATION_SHARE,
    WEALTH_SHARE,
    Household,
)

US_MU_BAR = Calibration().mu_bar

# ---------------------------------------------------------------------------------------------
# Germany: raw numbers as published, read on 2026-12-27. Persons in thousands, money in billion
# euros unless stated otherwise.
# ---------------------------------------------------------------------------------------------

SOURCES = {
    "employment": "Eurostat lfsa_egai2d, employed persons 15-74 by ISCO-08 occupation, 2025",
    "unemployment": "Eurostat lfsa_ugpis, unemployed persons by previous occupation, 2025",
    "flows": "Eurostat lfsi_long_q, quarterly labour market transitions, mean of 2025",
    "accounts": "Destatis, national accounts, 2025",
    "capital": "Eurostat nama_10_nfa_st, net fixed assets at current replacement cost, 2024",
    "productivity": "Eurostat nama_10_lp_ulc, real labour productivity per hour, 2010 and 2025",
    "population": "Eurostat proj_23np, population aged 20-64, baseline projection, 2024 and 2030",
    "research": "Eurostat rd_e_gerdtot, R&D spending in percent of GDP, 2025 (provisional)",
    "vacancies": "Eurostat jvs_q_r21, job vacancies, all sectors, the four quarters of 2025",
    "hires": "Bundesagentur fuer Arbeit, begonnene sozialversicherungspflichtige "
    "Beschaeftigungsverhaeltnisse without apprentices, 2025",
    "switching": "Bundesagentur fuer Arbeit, Berufliche Mobilitaet von Beschaeftigten, 2025, "
    "table 2 (new jobs by previous and new occupation, KldB 2010)",
    "wealth": "ECB, Distributional Wealth Accounts, net wealth of households in Germany, 2026 Q2",
    "benefit": "Sections 147 and 149 SGB III: 60 percent of net pay (67 with a child), as a rule "
    "for at most twelve months, up to 24 from the age of 58",
}

# ISCO major groups 1 to 4 (managers, professionals, technicians and associate professionals,
# clerks) plus group 52 (sales workers) come closest to the paper's twelve SOC groups.
EMPLOYED_COGNITIVE = {"1": 1860.6, "2": 9981.2, "3": 8448.1, "4": 5217.9, "52": 2447.4}
EMPLOYED_TOTAL, EMPLOYED_NO_OCCUPATION, EMPLOYED_ARMED_FORCES = 42312.3, 213.5, 160.1
EMPLOYED_GROUP_5 = 5911.9
UNEMPLOYED = {"1": 44.9, "2": 224.2, "3": 160.8, "4": 145.4, "5": 245.7, "7": 146.8, "8": 82.9, "9": 175.0}
UNEMPLOYED_TOTAL = 1692.1
STAYED_UNEMPLOYED, FOUND_WORK = 0.4917, 0.2815  # of the unemployed, from one quarter to the next

GDP, EMPLOYEE_PAY = 4529.7, 2472.1
WORKING, EMPLOYEES = 45725.0, 42061.0
DEPRECIATION = 918.3
GDP_2024, FIXED_ASSETS_2024 = 4386.94, 15872.831
PRODUCTIVITY = {2010: 89.464, 2025: 101.226}
WORKING_AGE = {2024: 49962.471, 2030: 47791.925}
RESEARCH_SHARE = 0.0307

VACANCIES = (1158.390, 1058.385, 1039.793, 1258.880)
HIRES, HIRES_APPRENTICES = 10562.217, 759.932
WORKING_DAYS = 26  # per month, as in the paper's filling rate

# New jobs in 2025 by the group of the previous and of the new occupation. KldB main groups 27, 31,
# 41-43, 61, 62, 71-73, 81, 83, 84 and 91-94 are counted as cognitive.
SWITCHES = {"CC": 3730182, "CN": 539594, "NC": 656680, "NN": 3532038}

GERMAN_WEALTH = {"bottom50": 0.0219, "top10": 0.5971, "top5": 0.4620}

TAKEN_OVER = {
    "sigma": "how easily tasks replace each other",
    "eps": "how readily new capital appears",
    "xi": "how slowly pay adjusts",
    "q_T_share": "how much quits respond to job prospects",
    "iota": "the curvature of matching",
    "one_minus_phi": "how much harder ideas are getting to find",
    "m_anchor": "today's reach of AI",
    "d_anchor": "today's use of AI",
}


def german_values() -> dict[str, float]:
    """The calibration values that the raw numbers above imply, before rounding."""
    cognitive = sum(EMPLOYED_COGNITIVE.values())
    other = EMPLOYED_TOTAL - EMPLOYED_NO_OCCUPATION - EMPLOYED_ARMED_FORCES - cognitive
    share = cognitive / (cognitive + other)

    # Separations: the statistics count the unemployed by previous occupation, not the flow. If
    # both groups find work equally fast, the two unemployment ratios stand in the same relation
    # as the two separation rates. Group 5 is split by employment.
    sales = EMPLOYED_COGNITIVE["52"] / EMPLOYED_GROUP_5
    out_C = sum(UNEMPLOYED[k] for k in "1234") + sales * UNEMPLOYED["5"]
    out_N = sum(UNEMPLOYED[k] for k in "789") + (1.0 - sales) * UNEMPLOYED["5"]
    ratio = (out_C / cognitive, out_N / other)
    mean = share * ratio[0] + (1.0 - share) * ratio[1]

    # The paper: separations equal the finding rate times the pool. The quarterly transitions
    # become a monthly rate with work and leaving the labor force as competing exits.
    pool = UNEMPLOYED_TOTAL / (EMPLOYED_TOTAL + UNEMPLOYED_TOTAL)
    exits = -math.log(STAYED_UNEMPLOYED) / 3.0
    finding = 1.0 - math.exp(-exits * FOUND_WORK / (1.0 - STAYED_UNEMPLOYED))

    # Self-employed people are paid like employees: the usual way to get at labor's share.
    labor = EMPLOYEE_PAY * WORKING / EMPLOYEES / GDP
    capital_output = FIXED_ASSETS_2024 / GDP_2024
    growth = (PRODUCTIVITY[2025] / PRODUCTIVITY[2010]) ** (1.0 / 15.0) - 1.0

    # The paper's filling rate: hires per vacancy and working day, summed up over a month.
    daily = (HIRES - HIRES_APPRENTICES) / 12.0 / WORKING_DAYS / (sum(VACANCIES) / 4.0)
    odds = (SWITCHES["CN"] / SWITCHES["CC"], SWITCHES["NC"] / SWITCHES["NN"])
    return {
        "s_L": labor,
        "share_C": share,
        "sep_C": ratio[0] / mean,
        "sep_N": ratio[1] / mean,
        "r_bar": (1.0 - labor) / capital_output,
        "delta": DEPRECIATION / GDP / capital_output,
        "g_A": labor * growth,
        "n": (WORKING_AGE[2030] / WORKING_AGE[2024]) ** (1.0 / 6.0) - 1.0,
        "iota_R": RESEARCH_SHARE,
        "pi_bar_mean": 1.0 - (1.0 - daily) ** WORKING_DAYS,
        "q_bar_annual": 12.0 * finding * pool / (1.0 - pool),
        "U_bar": pool,
        "mu_bar": math.sqrt(odds[0] * odds[1]),
    }


# The same values rounded to what the statistics can carry. These are what the model uses.
GERMAN_CALIBRATION = Calibration(
    s_L=0.593,
    share_C_override=0.667,
    sep_rel_override=(0.829, 1.343),
    r_bar=0.1124,
    delta=0.056,
    g_A=0.0049,
    n=-0.0074,
    iota_R=0.031,
    pi_bar_mean=0.52,
    q_bar_annual=0.059,
    U_bar=0.03845,
    mu_bar=0.164,
)


@dataclass(frozen=True)
class Country:
    """A calibration, who owns the wealth, and the example households of the page."""

    key: str
    calibration: Calibration
    wealth_share: dict[str, float]
    population_share: dict[str, float]
    households: tuple[Household, ...]

    @property
    def wealth_multiple(self) -> dict[str, float]:
        return {k: v / self.population_share[k] for k, v in self.wealth_share.items()}

    def household(self, key: str) -> Household:
        return next(h for h in self.households if h.key == key)


US = Country("us", Calibration(), WEALTH_SHARE, POPULATION_SHARE, HOUSEHOLDS)

_SHARE = {
    "bottom50": GERMAN_WEALTH["bottom50"],
    "next40": 1.0 - GERMAN_WEALTH["bottom50"] - GERMAN_WEALTH["top10"],
    "next5": GERMAN_WEALTH["top10"] - GERMAN_WEALTH["top5"],
    "top5": GERMAN_WEALTH["top5"],
}
_PEOPLE = {"bottom50": 0.50, "next40": 0.40, "next5": 0.05, "top5": 0.05}
_OWNS = {k: v / _PEOPLE[k] for k, v in _SHARE.items()}

# Unemployment benefit replaces 60 percent of net pay in the first year. The account has no taxes,
# so it is entered as 60 percent of the pay without AI.
BENEFIT = 0.60

GERMANY = Country(
    "de",
    GERMAN_CALIBRATION,
    _SHARE,
    _PEOPLE,
    (
        Household("knowledge_low", "C", True, _OWNS["bottom50"]),
        Household("knowledge_mid", "C", True, _OWNS["next40"]),
        Household("knowledge_benefit", "C", False, _OWNS["bottom50"], BENEFIT),
        Household("knowledge_out", "C", False, _OWNS["bottom50"]),
        Household("manual_low", "N", True, _OWNS["bottom50"]),
        Household("manual_mid", "N", True, _OWNS["next40"]),
        Household("owner", "C", True, _OWNS["top5"]),
    ),
)

COUNTRIES = {"us": US, "de": GERMANY}
