"""Check the bind mount as the app user and import the read-only legacy volume."""

from filecmp import cmp
from pathlib import Path
from shutil import copyfileobj
from tempfile import NamedTemporaryFile


def prepare(uploads: Path, legacy: Path | None = None) -> None:
    # A healthy HTTP endpoint alone does not guarantee that uploads can be saved.
    with NamedTemporaryFile(dir=uploads) as probe:
        probe.write(b"verso")
        probe.seek(0)
        if probe.read() != b"verso":
            raise OSError("Upload directory read/write check failed.")

    if legacy is None:
        return
    for source in legacy.iterdir():
        target = uploads / source.name
        if source.is_symlink() or not source.is_file() or target.is_symlink():
            raise ValueError(f"Unexpected upload path: {source.name!r}")
        if not target.exists():
            # Publish each complete file without ever replacing a competing write.
            with source.open("rb") as data, NamedTemporaryFile(dir=uploads) as staging:
                copyfileobj(data, staging)
                staging.flush()
                staged = Path(staging.name)
                staged.chmod(0o644)
                target.hardlink_to(staged)
        if not target.is_file() or not cmp(source, target, shallow=False):
            raise ValueError(f"Conflicting upload: {source.name!r}")


if __name__ == "__main__":
    old = Path("/legacy")
    prepare(Path("/app/uploads"), old if old.is_dir() else None)
