"""Front-end layout rules that a Python test can still keep in place (there is no JS test runner)."""

from __future__ import annotations

import re

from oknos import paths


def _js() -> str:
    return (paths.WEB_DIR / "app.js").read_text(encoding="utf-8")


def _renderer(js: str, name: str) -> str:
    """The source of RENDERERS.<name>, up to the next top-level definition."""
    start = js.index(f"RENDERERS.{name} = ")
    end = re.compile(r"^(RENDERERS\.|function |async function |const |let )", re.M).search(js, start + 1)
    return js[start:end.start() if end else len(js)]


def _call(src: str, start: int) -> str:
    """The call that starts at src[start], up to its closing parenthesis."""
    depth = 0
    for i in range(src.index("(", start), len(src)):
        depth += {"(": 1, ")": -1}.get(src[i], 0)
        if depth == 0:
            return src[start:i + 1]
    raise AssertionError("unclosed call")


def test_a_card_with_several_typed_cells_has_one_greek_keyboard():
    # 2026-11-30: a table of six cells drew six keyboards, one under another. Cards with several typed
    # inputs (a table, a sentence with several gaps) make their inputs without a keyboard and add one
    # shared keyboard, which types into the input that has the focus.
    js = _js()
    assert "function sharedKeyboard(inputs)" in js and "function greekKeyboard(target" in js
    for name in ("table_fill", "form"):
        src = _renderer(js, name)
        calls = [_call(src, m.start()) for m in re.finditer(r"greekInput\(", src)]
        assert calls, name
        assert all("keyboard: false" in c for c in calls), (name, calls)
        assert src.count("sharedKeyboard(") == 1, name


def test_the_hidden_attribute_always_hides():
    # A class that sets display (the keyboard's grid) must not undo the hidden attribute.
    css = (paths.WEB_DIR / "style.css").read_text(encoding="utf-8")
    assert re.search(r"^\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}", css, re.M)


def test_answered_cards_drop_their_keyboards():
    js = _js()
    feedback = js[js.index("function showFeedback("):]
    feedback = feedback[:feedback.index("\n}\n")]
    assert '.querySelectorAll(".keyboard").forEach(k => k.remove())' in feedback


def test_wide_tables_fade_where_they_scroll_on():
    # A chapter's table wider than a phone scrolls in its box; the side it can scroll towards fades.
    js = _js()
    assert js.count('{ class: "table-wrap" }') == 1 and js.count("tableWrap(") >= 4  # only inside tableWrap()
    css = (paths.WEB_DIR / "style.css").read_text(encoding="utf-8")
    assert ".table-wrap.more-right" in css and ".table-wrap.more-left" in css


def test_the_table_hint_goes_once_the_table_is_answered():
    src = _renderer(_js(), "table_fill")
    assert "hint.remove()" in src


def test_a_podcast_plays_only_in_the_dock_at_the_bottom():
    # 2026-12-06: the episode's page had its own <audio>, which scrolled out of view, and the dock at the
    # bottom came and went as the learner moved between screens (a hand-over on every route change). Now
    # there is one player, the dock, fixed to the bottom on every screen; the page's buttons drive it.
    js = _js()
    dock = js[js.index("function podDockLoad("):]
    assert 'h("audio", { controls: "", preload: "metadata" })' in dock[:dock.index("\n}\n")]
    player = js[js.index("function podEpisodePanel("):]
    player = player[:player.index("\n}\n")]
    assert 'h("audio"' not in player and "podDock.audio" in player
    assert "podHandOver" not in js and "pod-audio" not in js
    css = (paths.WEB_DIR / "style.css").read_text(encoding="utf-8")
    assert re.search(r"\.pod-dock \{ position: fixed;[^}]*bottom: 0", css)


def test_every_script_parses():
    # 2026-12-07: one extra ")" in coach.js (9ae3896) left the Coach screen blank, and no Python test saw it.
    # Each file is parsed as the module the browser loads, with Node when it is there.
    import shutil
    import subprocess

    import pytest

    node = shutil.which("node")
    if not node:
        pytest.skip("Node is not installed")
    for f in sorted(paths.WEB_DIR.glob("*.js")):
        done = subprocess.run([node, "--input-type=module", "--check"], input=f.read_bytes(), capture_output=True)
        assert done.returncode == 0, f"{f.name}: {done.stderr.decode('utf-8', 'replace')[-400:]}"


def test_a_screen_skips_its_empty_parts():
    """replaceChildren prints a null as the text "null" (the Book screen on Oknos B2, 2026-12-08, where there is
    no next course): every screen is drawn through fill(), which skips null, undefined and false as h() does."""
    js = _js()
    assert "function fill(el, ...children)" in js
    assert not re.search(r"(?<![\w.])app\.replaceChildren\(", js)


def test_the_reader_and_validate_read_chapter_markup_alike():
    """Bold inside italic (`*θέλω να **έρθετε***`) left raw asterisks in 31 explanations of the book, B1 and B2
    (2026-12-08). The reader's inlineParts and chapters.inline_parts must give the same parts for every inline
    text of the open chapters, and none may leave raw markup."""
    import json
    import shutil
    import subprocess

    import pytest

    from oknos import chapters

    texts = ["*θέλω να **έρθετε*** «x»", "***βαθιά** χρώματα* gördün", "**a *b***", "a * b", "[[καλά]] *i [[σπίτι]]*"]
    for pack in sorted((paths.CONTENT_DIR / "open").iterdir()):
        for f in chapters.chapter_files(pack):
            ch = chapters.parse(chapters.read_raw(f))
            assert ch.markup_problems() == [], f.name
            for _, _, b in ch.blocks():
                if isinstance(b, (chapters.Prose, chapters.Tip)):
                    texts += [b.tr, b.en]
    node = shutil.which("node")
    if not node:
        pytest.skip("Node is not installed")
    js = _js()
    start = js.index("function inlineParts(")
    body = js[start:js.index("\nfunction ", start + 1)]
    script = ("const inlineParts = new Function(" + json.dumps(body + "\nreturn inlineParts;") + ")();\n"
              "let d = ''; process.stdin.on('data', c => d += c).on('end', () =>"
              " process.stdout.write(JSON.stringify(JSON.parse(d).map(t => inlineParts(t)))));")
    done = subprocess.run([node, "-e", script], input=json.dumps(texts).encode("utf-8"), capture_output=True)
    assert done.returncode == 0, done.stderr.decode("utf-8", "replace")[-400:]

    def plain(parts):
        return [[k, plain(v) if k in ("b", "i") else v] for k, v in parts]

    got = json.loads(done.stdout.decode("utf-8"))
    for text, parts in zip(texts, got):
        assert parts == plain(chapters.inline_parts(text)), text


def test_the_hover_look_of_what_a_learner_taps_in_a_task_is_for_a_real_pointer_only():
    """iOS keeps :hover on the spot last tapped (PR #1): the options, the Greek keyboard's keys, the
    words of an odd_word line, the gap bank's chips, tappable words and the speaker buttons light up
    on hover only with a mouse or trackpad."""
    import re

    css = (paths.WEB_DIR / "style.css").read_text(encoding="utf-8")
    outside = re.sub(r"@media \(hover: hover\) \{(?:[^{}]|\{[^{}]*\})*\}", "", css)
    for sel in (".option:not(:disabled):hover", ".k:hover", ".odd-w:hover", ".chip-word:hover", ".w:hover", ".speak:hover"):
        assert sel in css and sel not in outside, sel
