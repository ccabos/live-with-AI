"""The vendored model against the paper's Tables 3, 5 and 6, at the printed precision.

Numbers from Korinek, Jones, Sacher, Cotter and McCrory (2026), "Economic Scenarios for
Transformative AI", The Anthropic Institute Working Paper No. 2026-02.
"""

import math
from dataclasses import replace

import pytest
from econ_scenarios import SCENARIOS, Calibration, readout, simulate

COLUMNS = ("modest", "substantial", "extreme")

# row of ``readout``: (modest, substantial, extreme), decimals printed
TABLE_3 = {
    "gdp": ((1.6, 8.3, 32.4), 1),
    "gdp_index": ((114.5, 122.1, 149.3), 1),
    "gdp_growth": ((2.4, 5.4, 15.4), 1),
    "wage_avg": ((0.7, 2.1, 9.7), 1),
    "wage_C": ((0.4, -0.3, -11.5), 1),
    "wage_N": ((1.1, 5.9, 33.6), 1),
    "net_return": ((6.6, 7.0, 8.3), 1),
    "capital": ((2.3, 13.8, 56.3), 1),
    "labor_share": ((59.4, 56.1, 45.2), 1),
    "capital_share": ((40.6, 43.9, 54.8), 1),
    "labor_income": ((0.6, 1.4, 0.5), 1),
    "wage_bill_C": ((-0.3, -4.6, -31.0), 1),
    "capital_income": ((3.1, 18.9, 81.4), 1),
    "employment_C": ((-0.5, -3.9, -21.5), 1),
    "unemployment_C": ((2.9, 4.5, 17.9), 1),
    "unemployment": ((3.9, 4.6, 11.9), 1),
    "tfp": ((0.7, 3.1, 13.4), 1),
    "tfp_growth": ((1.2, 2.3, 7.3), 1),
    "ideas": ((0.07, 0.20, 0.61), 2),
    "ideas_growth": ((1.69, 1.76, 2.02), 2),
}

# elasticity of capital supply: 1, 3, 6, infinity
TABLE_5 = {
    "substantial": {
        "gdp": (6.4, 8.3, 9.1, 10.0),
        "wage_avg": (-1.6, 2.1, 3.7, 5.6),
        "net_return": (7.6, 7.0, 6.8, 6.5),
        "capital": (9.3, 13.8, 15.7, 18.2),
        "labor_share": (55.1, 56.1, 56.5, 57.0),
    },
    "extreme": {
        "gdp": (21.3, 32.4, 37.2, 43.3),
        "wage_avg": (-9.2, 9.7, 18.3, 30.1),
        "net_return": (10.3, 8.3, 7.5, 6.5),
        "capital": (33.5, 56.3, 67.1, 82.2),
        "labor_share": (41.2, 45.2, 46.9, 49.1),
    },
}
ELASTICITIES = (1.0, 3.0, 6.0, math.inf)

# rigidity of the cognitive wage
TABLE_6 = {
    "substantial": (
        (0.5, 0.75, 0.9),
        {
            "gdp": (8.3, 7.9, 7.7),
            "wage_avg": (2.1, 2.2, 2.3),
            "wage_C": (-0.3, 0.7, 1.4),
            "wage_N": (5.9, 4.5, 3.7),
            "employment_C": (-3.9, -4.6, -5.0),
            "unemployment_C": (4.5, 5.1, 5.4),
            "unemployment": (4.6, 4.9, 5.2),
        },
    ),
    "extreme": (
        (0.0, 0.5, 0.75, 0.9),
        {
            "gdp": (36.6, 32.4, 30.5, 29.2),
            "wage_avg": (1.6, 9.7, 11.1, 11.9),
            "wage_C": (-42.2, -11.5, -2.9, 2.8),
            "wage_N": (70.1, 33.6, 25.8, 21.1),
            "employment_C": (-1.3, -21.5, -25.9, -28.5),
            "unemployment_C": (2.6, 17.9, 21.7, 24.0),
            "unemployment": (3.1, 11.9, 13.9, 15.2),
        },
    ),
}


def misses(got: dict, want: dict, decimals: int = 1) -> list[str]:
    """Rows further from the printed number than its rounding allows."""
    half = 0.5 * 10.0**-decimals + 1e-9
    return [
        f"{row}: model {got[row]:.4f}, paper {value}"
        for row, value in want.items()
        if abs(got[row] - value) > half
    ]


@pytest.mark.parametrize("column", range(3), ids=COLUMNS)
def test_table_3(column) -> None:
    got = readout(simulate(SCENARIOS[COLUMNS[column]]))
    wrong = [
        miss
        for row, (values, decimals) in TABLE_3.items()
        for miss in misses(got, {row: values[column]}, decimals)
    ]
    assert not wrong, wrong


@pytest.mark.parametrize("name", TABLE_5)
@pytest.mark.parametrize("column", range(4), ids=[f"eps={e:g}" for e in ELASTICITIES])
def test_table_5(name, column) -> None:
    cal = replace(Calibration(), eps=ELASTICITIES[column])
    got = readout(simulate(SCENARIOS[name], cal))
    assert not misses(got, {row: v[column] for row, v in TABLE_5[name].items()})


@pytest.mark.parametrize(
    ("name", "column"),
    [(name, i) for name, (rigidities, _) in TABLE_6.items() for i in range(len(rigidities))],
)
def test_table_6(name, column) -> None:
    rigidities, rows = TABLE_6[name]
    cal = replace(Calibration(), xi=rigidities[column])
    got = readout(simulate(SCENARIOS[name], cal))
    assert not misses(got, {row: v[column] for row, v in rows.items()})


def test_a_wrong_model_is_caught() -> None:
    """The comparison can fail: a labor share off by one point misses published numbers."""
    got = readout(simulate(SCENARIOS["extreme"], replace(Calibration(), s_L=0.61)))
    assert misses(got, {row: v[2] for row, (v, d) in TABLE_3.items() if d == 1})
