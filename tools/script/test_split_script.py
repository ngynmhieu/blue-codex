import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from split_script import add_missing, main, parse, split_sentences


class Split(unittest.TestCase):
    def test_sentences(self):
        self.assertEqual(split_sentences("Halt! Who goes there?"), ["Halt!", "Who goes there?"])
        self.assertEqual(split_sentences("Wait... no. Go on."), ["Wait... no.", "Go on."])
        self.assertEqual(split_sentences('He said "Run!" Then he left.'), ['He said "Run!"', "Then he left."])
        self.assertEqual(split_sentences("... Fine."), ["... Fine."])
        self.assertEqual(split_sentences("Fine. ..."), ["Fine. ..."])

    def test_parse(self):
        wiki = ("====The Gate====\n\n'''Guard (1)''': (sighs) Halt! <!--x-->Who goes [[There|there]]?\n"
                "'''Cook''' to the guard: ''Soup'' is ready.\n'''Cook''': ...\nplain text\n")
        self.assertEqual(parse(wiki), [
            {"id": "l0001", "speaker": "Guard (1)", "scene": "The Gate", "sentences": [
                {"id": "l0001.1", "en": "Halt!"}, {"id": "l0001.2", "en": "Who goes there?"}]},
            {"id": "l0002", "speaker": "Cook", "scene": "The Gate", "sentences": [
                {"id": "l0002.1", "en": "Soup is ready."}]}])

    def test_names_with_an_apostrophe(self):
        self.assertEqual([x["speaker"] for x in parse("'''Cook's Wife''': Soup is ready.")], ["Cook's Wife"])
        self.assertEqual([x["speaker"] for x in parse("'''Cook'''': One quote mark too many.")], ["Cook"])
        self.assertEqual(parse("'''''A Title''''' is a game: it has a script."), [])

    def test_tells_how_many_bold_rows_were_skipped(self):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()) as said:
            src = Path(d, "s.txt")
            src.write_text("'''Cook''': Soup.\n'''Cook''': ...\n'''A note''' in bold.\n", encoding="utf-8")
            main([str(src), str(Path(d, "lines.jsonl"))])
            self.assertIn("bold rows skipped: 2 (rows 2, 3)", said.getvalue())

    CENTRED = ("====The Kitchen====\n\'\'\'Cook\'\'\': Soup.\n\n\'\'\'Narration\'\'\' (\'\'voice\'\'):\n<div style=\"text-align:center\">\n"
               "It was a cold night<br>The cook slept<br>and dreamt. Soup boiled over.\n\nNobody<br>\nwoke.\n</div>\n\n\'\'\'Guard\'\'\': Fire!\n")

    def test_centred_text_under_a_name(self):
        lines = parse(self.CENTRED)
        self.assertEqual([x["speaker"] for x in lines], ["Cook", "Narration", "Guard"])
        self.assertEqual([s["en"] for s in lines[1]["sentences"]],
                         ["It was a cold night", "The cook slept and dreamt.", "Soup boiled over.", "Nobody woke."])
        self.assertEqual([x.get("plain") for x in lines], [None, True, None])

    def test_centred_text_without_an_end_takes_no_dialogue(self):
        skipped = []
        lines = parse("'''Narration''':\n<div>\nIt was cold.\n\n'''Guard''': Halt!\n'''Narration''':\n<div>Night fell.</DIV>\n", skipped)
        self.assertEqual([[s["en"] for s in x["sentences"]] for x in lines], [["Halt!"], ["Night fell."]])
        self.assertEqual(skipped, [1])

    def test_a_bold_row_in_centred_text_is_not_skipped(self):
        skipped = []
        lines = parse("'''Narration''':\n<div>\n'''Night fell.'''\n</div>\n'''Notes'''\n", skipped)
        self.assertEqual(([s["en"] for s in lines[0]["sentences"]], skipped), (["Night fell."], [5]))

    def test_a_row_that_goes_on_is_part_of_the_sentence(self):
        for text in ("It was cold\nand dark.", "It was cold<br>''and dark.''", "It was cold<br />\nand dark.", "It was cold<br>[[Night|and]] dark."):
            self.assertEqual([s["en"] for s in parse(f"'''Narration''':\n<div>\n{text}\n</div>")[0]["sentences"]], ["It was cold and dark."])

    def test_an_id_is_never_used_twice(self):
        line = lambda id, en: {"id": id, "speaker": "Cook", "sentences": [{"id": f"{id}.1", "en": en}]}
        old = [line("l0001", "One."), line("l0001n1", "Three."), line("l0002", "Five.")]
        new = [line(str(n), en) for n, en in enumerate(["Zero.", "One.", "Two.", "Three.", "Four.", "Five."])]
        out, added = add_missing(old, new)
        ids = [x["id"] for x in out]
        self.assertEqual((added, len(set(ids)), len(ids)), (3, 6, 6))
        self.assertEqual([x for x in out if x in old], old)

    def test_text_that_is_only_on_the_screen_is_plain(self):
        self.assertIs(parse("\'\'\'On-screen\'\'\': The next day")[0]["plain"], True)

    def test_adds_what_an_older_file_misses_and_keeps_its_ids(self):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()) as said:
            src, out = Path(d, "s.txt"), Path(d, "lines.jsonl")
            src.write_text(self.CENTRED, encoding="utf-8")
            old = [{"id": "l0001", "speaker": "Cook", "scene": "The Kitchen", "sentences": [{"id": "l0001.1", "en": "Soup."}]},
                   {"id": "l0002", "speaker": "Guard", "scene": "The Kitchen", "sentences": [
                       {"id": "l0002.1a", "en": "Fi"}, {"id": "l0002.1b", "en": "re!"}]}]
            out.write_text("".join(json.dumps(x) + "\n" for x in old), encoding="utf-8")
            self.assertEqual(main(["--add", str(src), str(out)]), 0)
            new = [json.loads(x) for x in out.read_text(encoding="utf-8").splitlines()]
            self.assertEqual([new[0], new[2]], old)
            self.assertEqual((new[1]["id"], new[1]["sentences"][0]["id"], new[1]["plain"]), ("l0001n1", "l0001n1.1", True))
            self.assertIn("lines added: 1", said.getvalue())
            before = out.read_bytes()
            self.assertEqual(main(["--add", str(src), str(out)]), 0)
            self.assertEqual(out.read_bytes(), before)

    def test_adds_only_to_a_file_that_is_there(self):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()) as said:
            src, out = Path(d, "s.txt"), Path(d, "lines.jsonl")
            src.write_text(self.CENTRED, encoding="utf-8")
            self.assertEqual(main(["--add", str(src), str(out)]), 1)
            self.assertIn("without --add", said.getvalue())
            self.assertFalse(out.exists())

    def test_never_overwrites(self):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            src, out = Path(d, "s.txt"), Path(d, "script", "lines.jsonl")
            src.write_text("'''Cook''': Soup.", encoding="utf-8")
            self.assertEqual(main([str(src), str(out)]), 0)
            before = out.read_bytes()
            self.assertEqual(main([str(src), str(out)]), 1)
            self.assertEqual(out.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
