"""Build the two self-contained pages from lab/web.

    python3 lab/build.py

Each language has one source file with its prose and its strings. The style sheet, the model and
the page script are shared and are written into both, so the two pages cannot drift apart.
"""

from __future__ import annotations

import re
from pathlib import Path

LAB = Path(__file__).resolve().parent
WEB = LAB / "web"
LANGUAGES = ("en", "de")
OUTPUT = {
    "en": LAB.parent / "abundance.html",
    "de": LAB.parent / "abundance.de.html",
}
INCLUDE = re.compile(r"^[ \t]*/\* include (\S+) \*/$", re.MULTILINE)


def render(lang: str) -> str:
    """The finished page of one language."""
    source = (WEB / f"page.{lang}.html").read_text(encoding="utf-8")
    page = INCLUDE.sub(
        lambda match: (WEB / match.group(1)).read_text(encoding="utf-8").rstrip("\n"),
        source,
    )
    notice = f"<!-- Built by lab/build.py from lab/web/page.{lang}.html. Edit that file, not this one. -->"
    return page.replace("<!doctype html>\n", f"<!doctype html>\n{notice}\n", 1)


if __name__ == "__main__":
    for lang in LANGUAGES:
        OUTPUT[lang].write_text(render(lang), encoding="utf-8")
        print(f"wrote {OUTPUT[lang].name}")
