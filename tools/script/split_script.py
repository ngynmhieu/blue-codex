"""Turns a game's wiki script into lines.jsonl, one script line per row, split
into sentences with fixed ids. Run once per game; see README.md.

    python tools/script/split_script.py <wiki file> <output file>
    python tools/script/split_script.py --add <wiki file> <output file>   adds only what is missing
"""

import difflib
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


def without_links(text: str) -> str:
    return re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)


def clean(text: str) -> str:
    text = re.sub(r"<!--.*?-->|<[^>]+>|'''|''", "", text)
    text = without_links(text)
    text = re.sub(r"\([^)]*\)", " ", text)
    return " ".join(text.split())


def centred(rows: list[str]) -> list[str]:
    """The sentences of centred text: `rows` begin with `<div`. Every paragraph, and
    every row that starts anew, is a sentence of its own, with or without a full stop."""
    text = re.sub(r"'''|''|<!--.*?-->|<(?!br\b)[^>]+>", "", without_links("\n".join(rows)))
    text = re.sub(r"(?:<br\s*/?>[ \n]*|\n)(?=[a-z])", " ", text)
    parts = re.split(r"<br\s*/?>|\n", text)
    return [s for part in parts for s in split_sentences(clean(part)) if has_words(s)]


def centred_rows(rows: list[str]) -> list[str]:
    """`rows` up to the end of the centred text; none when the next line or scene comes first."""
    for n, row in enumerate(rows):
        if LINE.match(row) or SCENE.match(row):
            break
        if "</div>" in row.lower():
            return rows[: n + 1]
    return []


def parse(text: str, skipped: list[int] | None = None) -> list[dict]:
    """The script lines. Numbers of bold rows that gave none go in `skipped`."""
    lines, scene, taken = [], "", 0  # the last row of the centred text above
    rows = text.splitlines()
    for number, row in enumerate(rows, 1):
        before = len(lines)
        if m := SCENE.match(row):
            scene = clean(m[1])
        elif m := LINE.match(row):
            sentences, plain = split_sentences(clean(m[3])), m[1].strip() == "On-screen"
            if not m[3].strip() and number < len(rows) and rows[number].startswith("<div"):
                own = centred_rows(rows[number:])
                sentences, plain, taken = centred(own), True, number + len(own)
            if sentences:
                id = f"l{len(lines) + 1:04}"
                lines.append({
                    "id": id,
                    "speaker": m[1].strip(),
                    "scene": scene,
                    **({"plain": True} if plain else {}),
                    "sentences": number_them(id, sentences),
                })
        if skipped is not None and row.startswith("'''") and len(lines) == before and (number > taken or LINE.match(row)):
            skipped.append(number)
    return lines


def number_them(id: str, sentences: list[str]) -> list[dict]:
    return [{"id": f"{id}.{n}", "en": s} for n, s in enumerate(sentences, 1)]


def add_missing(old: list[dict], new: list[dict]) -> tuple[list[dict], int]:
    """`old` with the lines that only `new` has, in their places. Old lines keep their
    ids and words; a new one is named after the line before it: l0003n1, l0003n2."""
    taken = {line["id"] for line in old}
    said = lambda line: (line["speaker"], "".join(c for s in line["sentences"] for c in s["en"] if c.isalnum()))
    out, added, last, extra = [], 0, "l0000", 0
    same = difflib.SequenceMatcher(None, [said(x) for x in old], [said(x) for x in new], autojunk=False)
    for kind, a, b, c, d in same.get_opcodes():
        for n, line in enumerate(old[a:b]):
            plain = {"plain": True} if kind == "equal" and new[c + n].get("plain") else {}
            head = {k: v for k, v in line.items() if k != "sentences"}
            out.append({**head, **plain, "sentences": line["sentences"]})
            last, extra = line["id"], 0
        if kind in ("insert", "replace"):
            for line in new[c:d]:
                extra, added = extra + 1, added + 1
                while f"{last}n{extra}" in taken:
                    extra += 1
                id = f"{last}n{extra}"
                taken.add(id)
                out.append({**line, "id": id, "sentences": number_them(id, [s["en"] for s in line["sentences"]])})
    return out, added


def write(out: Path, lines: list[dict]) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as f:
        f.writelines(json.dumps(line, ensure_ascii=False) + "\n" for line in lines)
    tmp.replace(out)


def main(argv: list[str]) -> int:
    adding = argv[:1] == ["--add"]
    argv = argv[adding:]
    if len(argv) != 2:
        print("usage: python tools/script/split_script.py [--add] <wiki file> <output file>")
        return 1
    src, out = Path(argv[0]), Path(argv[1])
    if out.exists() and not adding:
        print(f"{out} already exists. New ids would break its translations, so nothing was written.")
        return 1
    if adding and not out.exists():
        print(f"{out} is not there yet. Run it without --add first.")
        return 1
    skipped: list[int] = []
    lines = parse(src.read_text(encoding="utf-8-sig"), skipped)
    if adding:
        old = [json.loads(row) for row in out.read_text(encoding="utf-8-sig").splitlines() if row.strip()]
        lines, added = add_missing(old, lines)
        print(f"lines added: {added}")
    write(out, lines)
    print(f"lines: {len(lines)}, sentences: {sum(len(x['sentences']) for x in lines)}")
    if skipped:
        print(f"bold rows skipped: {len(skipped)} (rows {', '.join(map(str, skipped))})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
