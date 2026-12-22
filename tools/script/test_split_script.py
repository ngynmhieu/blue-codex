import contextlib
import io
import tempfile
import unittest
from pathlib import Path

from split_script import main, parse, split_sentences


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
