"""Print verbatim COPIES of production function definitions for the prelude.

usage: python3 -I copy_functions.py <migrations dir> <name>=<migration file> ...

For each pair, the LAST `CREATE [OR REPLACE] FUNCTION church.<name>(` in that
migration file is printed, from its first line to the end of its dollar-quoted
body and the semicolon, preceded by a `-- COPY` marker. Nothing is edited, so
the test runs the code production runs.
"""
import re
import sys

mig_dir = sys.argv[1]
for pair in sys.argv[2:]:
    name, fname = pair.split("=", 1)
    text = open(f"{mig_dir}/{fname}", encoding="utf-8").read()
    starts = [m.start() for m in re.finditer(
        r"CREATE (?:OR REPLACE )?FUNCTION church\." + re.escape(name) + r"\s*\(", text)]
    if not starts:
        sys.exit(f"copy_functions: {name} not found in {fname}")
    start = starts[-1]
    m = re.compile(r"\bAS\s+(\$[A-Za-z_]*\$)").search(text, start)
    if not m:
        sys.exit(f"copy_functions: no body for {name}")
    tag = m.group(1)
    body_end = text.index(tag, m.end()) + len(tag)
    semi = text.index(";", body_end) + 1
    print(f"-- COPY church.{name} from {fname}")
    print(text[start:semi])
    print()
