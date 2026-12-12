from oknos import __version__, db


def test_health_endpoint(client):
    r = client.get("/health").json()
    assert r["app"] == "oknos"
    assert r["ok"] is True
    assert r["greek_roundtrip"] is True
    assert r["greek_sample"] == db.GREEK_SAMPLE
    assert r["schema_version"] == 7
    assert r["items"] >= 20
    assert isinstance(r["pid"], int)
    assert r["version"] == __version__


def test_the_version_is_one_semver_everywhere():
    """pyproject.toml, oknos.__version__ and the newest CHANGELOG.md release say the same version."""
    import re
    import tomllib

    from oknos import paths
    root = paths.REPO_ROOT
    project = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    assert re.fullmatch(r"\d+\.\d+\.\d+", __version__) and project == __version__
    releases = re.findall(r"^## \[(\d+\.\d+\.\d+)\]", (root / "CHANGELOG.md").read_text(encoding="utf-8"), re.M)
    assert releases and releases[0] == __version__


def test_migrations_are_idempotent(learner):
    conn = db.connect()
    assert db.migrate(conn) == 7
    assert db.migrate(conn) == 7
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"meta", "items", "sessions", "attempts", "review_state", "lookups", "flags"} <= tables


def test_cli_health_offline(learner, capsys):
    from oknos.cli import main

    assert main(["health"]) == 0
    out = capsys.readouterr().out
    assert db.GREEK_SAMPLE in out
    assert main(["health", "--server"]) == 1  # nothing is running for this temp learner folder


def test_cli_validate(capsys):
    from oknos import paths
    from oknos.cli import main

    assert main(["validate", str(paths.CONTENT_DIR / "open" / "open-shared-words-tr")]) == 0
    assert "Everything is valid." in capsys.readouterr().out
