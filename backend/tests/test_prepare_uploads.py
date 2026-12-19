from pathlib import Path

import pytest

from prepare_uploads import prepare


def test_check_does_not_leave_files(tmp_path):
    prepare(tmp_path)
    assert not list(tmp_path.iterdir())


def test_import_preserves_both_sources_and_can_be_retried(tmp_path):
    old = tmp_path / "old"
    old.mkdir()
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    (old / "legacy.webp").write_bytes(b"old image")
    (uploads / "new.webp").write_bytes(b"new image")
    prepare(uploads, old)
    prepare(uploads, old)
    assert (old / "legacy.webp").read_bytes() == b"old image"
    assert {f.name: f.read_bytes() for f in uploads.iterdir()} == {
        "legacy.webp": b"old image",
        "new.webp": b"new image",
    }
    (uploads / "legacy.webp").unlink()
    prepare(uploads)
    assert not (uploads / "legacy.webp").exists()


def test_same_name_and_size_with_different_bytes_is_a_conflict(tmp_path):
    old = tmp_path / "old"
    old.mkdir()
    source = old / "image.webp"
    source.write_bytes(b"abc")
    target = tmp_path / "image.webp"
    target.write_bytes(b"xyz")
    with pytest.raises(ValueError, match="Conflicting upload"):
        prepare(tmp_path, old)
    assert source.read_bytes() == b"abc"
    assert target.read_bytes() == b"xyz"


def test_import_rejects_links(tmp_path: Path):
    old = tmp_path / "old"
    old.mkdir()
    source = old / "image.webp"
    source.write_bytes(b"image")
    try:
        (tmp_path / "image.webp").symlink_to(source)
    except OSError:
        pytest.skip("Creating symbolic links is unavailable")
    with pytest.raises(ValueError, match="Unexpected upload path"):
        prepare(tmp_path, old)
    assert source.read_bytes() == b"image"
