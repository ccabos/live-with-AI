"""One dial through the paper's three scenarios.

The paper publishes three points: modest, substantial and extreme. ``scenario_at`` draws a
straight line between neighbouring points in every scenario parameter, so that pace 0, 1 and 2
are the paper's scenarios exactly and everything between them is our interpolation, not theirs.

A reader may also pin single assumptions (``DIALS``). A pinned dial keeps its value at every
pace; the others go on following the pace.
"""

from __future__ import annotations

import math
from dataclasses import fields, replace

from econ_scenarios import EXTREME, MODEST, SUBSTANTIAL, Calibration, Scenario

from .countries import US, US_MU_BAR, Country

POINTS = (MODEST, SUBSTANTIAL, EXTREME)
INTERPOLATED = ("m_2030", "d_2030", "a_anchor", "g_a", "psi", "rho", "mu", "theta_H")
YEARS_TO_2030 = 3.5  # from the mid-2026 anchor to the start of 2030

# The paper reads a re-employment time in months as mu = mu-bar * 3 / months (Appendix B.3).
MONTHS_AT_MU_BAR = 3.0

# dial: unit in which the page shows it. The first six belong to the scenario, the last two to
# the calibration that all three scenarios share.
DIALS = {
    "reach": "share of all work tasks AI can take part in by 2030 (m_2030)",
    "use": "share of those tasks it is actually used for in 2030 (d_2030)",
    "gain": "how many times faster such a task gets by 2030 (exp a_2030)",
    "alone": "share of AI-performed work with nobody in the loop (psi)",
    "new_tasks": "new human tasks created per task automated (rho)",
    "months": "months a displaced worker needs to find work in the other group (mu)",
    "capital_supply": "elasticity of capital supply (epsilon)",
    "wage_rigidity": "share of a wage gap that survives a year (xi)",
}


def scenario_at(
    pace: float,
    pinned: dict[str, float] | None = None,
    country: Country = US,
) -> tuple[Scenario, Calibration]:
    """The scenario and calibration at ``pace`` in [0, 2], with the dials in ``pinned`` held fixed.

    The scenarios are the same in every country. The one that is stated relative to normal times,
    the months a change of occupation takes, stays the same in months.
    """
    if not 0.0 <= pace <= 2.0:
        msg = f"pace must lie in [0, 2], got {pace}"
        raise ValueError(msg)
    pinned = {} if pinned is None else pinned
    unknown = set(pinned) - set(DIALS)
    if unknown:
        msg = f"unknown dials: {sorted(unknown)}"
        raise ValueError(msg)

    lower = min(1, int(pace))
    w = pace - lower
    lo, hi = POINTS[lower], POINTS[lower + 1]
    values = {
        k: (1.0 - w) * getattr(lo, k) + w * getattr(hi, k) for k in INTERPOLATED
    }
    cal = country.calibration
    values["mu"] *= cal.mu_bar / US_MU_BAR

    if "reach" in pinned:
        values["m_2030"] = pinned["reach"]
    if "use" in pinned:
        values["d_2030"] = pinned["use"]
    if "gain" in pinned:
        a_2030 = math.log(pinned["gain"])
        # A gain below today's anchor holds flat from mid-2026, as in the authors' explorer.
        values["a_anchor"] = min(values["a_anchor"], a_2030)
        values["g_a"] = (a_2030 - values["a_anchor"]) / YEARS_TO_2030
    if "alone" in pinned:
        values["psi"] = pinned["alone"]
    if "new_tasks" in pinned:
        values["rho"] = pinned["new_tasks"]
    if "months" in pinned:
        values["mu"] = min(1.0, cal.mu_bar * MONTHS_AT_MU_BAR / pinned["months"])
    if "capital_supply" in pinned:
        cal = replace(cal, eps=pinned["capital_supply"])
    if "wage_rigidity" in pinned:
        cal = replace(cal, xi=pinned["wage_rigidity"])

    return Scenario(name=f"pace {pace:g}", **values), cal


assert set(INTERPOLATED) <= {f.name for f in fields(Scenario)}
