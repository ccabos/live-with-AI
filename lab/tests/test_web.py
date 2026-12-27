"""The page: its model is the Python model, and the two built files are current."""

import json
import math
import re
import subprocess
from pathlib import Path

import pytest
from build import LANGUAGES, OUTPUT, render
from econ_scenarios import simulate
from extensions import COUNTRIES, accounts, break_even_share, income_change, scenario_at

WEB = Path(__file__).resolve().parents[1] / "web"
SHARED = (0.0, 0.35, 1.0)
SETTINGS = [
    *[{"pace": p / 10, "pinned": {}} for p in range(0, 21, 2)],
    {"pace": 0.3, "pinned": {"reach": 0.6, "use": 0.9}},
    {"pace": 1.0, "pinned": {"gain": 1.1, "alone": 1.0, "new_tasks": 0.0}},
    {"pace": 1.0, "pinned": {"gain": 3.0, "alone": 0.0, "new_tasks": 1.0}},
    {"pace": 1.7, "pinned": {"months": 36.0, "wage_rigidity": 0.9}},
    {"pace": 2.0, "pinned": {"wage_rigidity": 0.0}},
    {"pace": 2.0, "pinned": {"capital_supply": 1.0}},
    {"pace": 2.0, "pinned": {"capital_supply": 10.0, "months": 1.0}},
]
CASES = [
    {**s, "country": key, "abroad": abroad}
    for key, abroad in (("us", 0.0), ("de", 0.0), ("de", 0.4))
    for s in (SETTINGS if abroad == 0.0 else SETTINGS[5::5])
]
# Python field: name in web/model.js
CALIBRATION = {
    "sigma": "sigma", "s_L": "s_L", "share_C": "shareC", "sep_rel": "sepRel", "r_bar": "r_bar",
    "delta": "delta", "g_A": "g_A", "g": "g", "n": "n", "iota": "iota", "pi_bar_mean": "piBar",
    "q_bar_annual": "qAnnual", "q_T_share": "qT", "U_bar": "U_bar", "mu_bar": "mu_bar",
    "m_anchor": "mAnchor", "d_anchor": "dAnchor", "m_bar": "mCeiling",
}  # fmt: skip


@pytest.fixture(scope="module")
def browser():
    """What web/model.js computes for every case, run once under Node.js."""
    cases = [{**c, "shared": SHARED} for c in CASES]
    done = subprocess.run(
        ["node", str(WEB / "parity.js")],
        input=json.dumps(cases),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(done.stdout)


@pytest.mark.parametrize("i", range(len(CASES)), ids=lambda i: json.dumps(CASES[i]))
def test_the_page_computes_what_python_computes(browser, i) -> None:
    case, got = CASES[i], browser[i]
    assert "error" not in got, got
    country = COUNTRIES[case["country"]]
    scenario, cal = scenario_at(case["pace"], case["pinned"], country)
    for field, name in CALIBRATION.items():
        assert got["cal"][name] == pytest.approx(getattr(cal, field), rel=1e-14), field
    sim = simulate(scenario, cal)
    for name, values in got["series"].items():
        want = sim[name]
        assert len(values) == len(want), name
        worst = max(abs(a - b) for a, b in zip(values, want, strict=True))
        assert worst < 1e-11, f"{name} differs by {worst:.2e}"

    acc = accounts(sim)
    for name in ("wage_0", "wage_C", "wage_N", "capital_0", "pool_existing", "pool_new", "pool"):
        assert got["accounts"][name] == pytest.approx(getattr(acc, name), abs=1e-11), name
    for household, row in zip(country.households, got["households"], strict=True):
        assert row["key"] == household.key
        assert row["wealth"] == pytest.approx(household.wealth, rel=1e-14)
        for shared, change in zip(SHARED, row["change"], strict=True):
            assert change == pytest.approx(
                income_change(acc, household, shared, case["abroad"]), abs=1e-11
            )
        want = break_even_share(acc, household, case["abroad"])
        if want is None:
            assert row["breakEven"] is None
        else:
            assert row["breakEven"] == pytest.approx(want, abs=1e-9)
    for name, value in case["pinned"].items():
        assert math.isclose(got["dials"][name], value, rel_tol=1e-12), name


@pytest.mark.parametrize("lang", LANGUAGES)
def test_the_built_page_is_current(lang) -> None:
    assert OUTPUT[lang].read_text(encoding="utf-8") == render(lang), (
        "run: python3 lab/build.py"
    )


def _strings(lang):
    page = render(lang)
    block = re.search(r'<script type="application/json" id="strings">(.*?)</script>', page, re.S)
    return json.loads(block.group(1))


def _shape(value):
    if isinstance(value, dict):
        return {k: _shape(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_shape(v) for v in value]
    return sorted(re.findall(r"\{\w+\}", value)) if isinstance(value, str) else None


def test_both_languages_say_the_same_things() -> None:
    """Same strings with the same placeholders, and the same elements for the script to fill."""
    assert _shape(_strings("en")) == _shape(_strings("de"))
    ids = {lang: re.findall(r'\bid="([\w-]+)"', render(lang)) for lang in LANGUAGES}
    assert ids["en"] == ids["de"]
    assert len(ids["en"]) == len(set(ids["en"]))


@pytest.mark.parametrize("lang", LANGUAGES)
def test_the_page_loads_nothing_from_elsewhere(lang) -> None:
    page = render(lang)
    assert not re.search(r"<(?:script|img|iframe)[^>]+src=|<link[^>]+stylesheet|@import|url\((?!#)", page)
