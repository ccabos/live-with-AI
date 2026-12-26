# Where this model comes from

`econ_scenarios/` is an unmodified copy of `code/econ_scenarios/` from
[econ-ark/econ-scenarios](https://github.com/econ-ark/econ-scenarios), commit
`87170faa3cb81e5462901b5a68a6465dd8a3ce19` (25 September 2026), by Alan Lujan, Johns Hopkins
University. MIT License, see `LICENSE`. Cite it as in `CITATION.cff`
([DOI 10.5281/zenodo.22839070](https://doi.org/10.5281/zenodo.22839070)).

It is an independent reproduction of

> Korinek, Anton, Charles I. Jones, Szymon Sacher, Tess Cotter and Peter McCrory (2026),
> "Economic Scenarios for Transformative AI", The Anthropic Institute Working Paper No. 2026-02.

The paper itself is under "all rights reserved". This repository quotes numbers from its tables
and links to it; it contains none of its text or figures. The authors' scenario explorer carries no
license, so nothing of it is here either.

`SHA256SUMS` pins the copy, and `lab/tests/test_extensions.py` fails if a file in it changes. Our own
additions live in `lab/extensions/`. To update the copy, replace the files, run
`sha256sum econ_scenarios/*.py > SHA256SUMS` in this directory, note the new commit here, and
run the tests.

`lab/tests/upstream/` holds two of that repository's test files. `test_quit_order.py` is unchanged;
`test_model.py` builds its calibration directly instead of importing it from the validation package,
which is not copied.
