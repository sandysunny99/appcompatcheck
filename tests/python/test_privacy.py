from appcompat.privacy import redact_text


def test_redacts_profile_paths_and_emails() -> None:
    text = r"C:\Users\Alice Smith\Documents\x.txt /home/bob/file a@b.co"
    out = redact_text(text)
    assert "Alice" not in out
    assert "bob" not in out
    assert "a@b.co" not in out


def test_truncates() -> None:
    assert len(redact_text("x" * 5000, 100)) == 100
