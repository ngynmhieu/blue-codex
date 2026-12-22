"""Turns a game's wiki script into lines.jsonl, one script line per row, split
into sentences with fixed ids. Run once per game; see README.md.

    python tools/script/split_script.py <wiki file> <output file>
"""

import json
import re
import sys
from pathlib import Path

# The name may hold an apostrophe, but not start with a quote mark.
LINE = re.compile(r"'''((?!')(?:[^'\n]|'(?!''))+)'''([^:\n]*):\s*(.*)$")
SCENE = re.compile(r"====\s*([^=].*?)\s*====\s*$")
# A run of end marks, maybe a closing quote, then a space and a new start.
END = re.compile(r"""[.!?…]+["”’']?\s+(?=["“‘']?[A-Z0-9])""")


def has_words(text: str) -> bool:
    return any(c.isalnum() for c in text)


def split_sentences(text: str) -> list[str]:
    pieces, start = [], 0
    for m in END.finditer(text):
        pieces.append(text[start : m.end()].strip())
        start = m.end()
    pieces.append(text[start:].strip())
    out, waiting = [], ""
    for p in pieces:
        p = f"{waiting} {p}".strip()
        if has_words(p):
            out.append(p)
            waiting = ""
        else:
            waiting = p
    if waiting and out:
        out[-1] += f" {waiting}"
    return out


def clean(text: str) -> str:
    text = re.sub(r"<!--.*?-->|<[^>]+>|'''|''", "", text)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"\([^)]*\)", " ", text)
    return " ".join(text.split())


def parse(text: str, skipped: list[int] | None = None) -> list[dict]:
    """The script lines. Numbers of bold rows that gave none go in `skipped`."""
    lines, scene = [], ""
    for number, row in enumerate(text.splitlines(), 1):
        before = len(lines)
        if m := SCENE.match(row):
            scene = clean(m[1])
        elif m := LINE.match(row):
            sentences = split_sentences(clean(m[3]))
            if sentences:
                id = f"l{len(lines) + 1:04}"
                lines.append({
                    "id": id,
                    "speaker": m[1].strip(),
                    "scene": scene,
                    "sentences": [{"id": f"{id}.{n}", "en": s} for n, s in enumerate(sentences, 1)],
                })
        if skipped is not None and row.startswith("'''") and len(lines) == before:
            skipped.append(number)
    return lines


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: python tools/script/split_script.py <wiki file> <output file>")
        return 1
    src, out = Path(argv[0]), Path(argv[1])
    if out.exists():
        print(f"{out} already exists. New ids would break its translations, so nothing was written.")
        return 1
    skipped: list[int] = []
    lines = parse(src.read_text(encoding="utf-8-sig"), skipped)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as f:
        f.writelines(json.dumps(line, ensure_ascii=False) + "\n" for line in lines)
    tmp.rename(out)
    print(f"lines: {len(lines)}, sentences: {sum(len(x['sentences']) for x in lines)}")
    if skipped:
        print(f"bold rows skipped: {len(skipped)} (rows {', '.join(map(str, skipped))})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
