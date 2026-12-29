"""Prepare SDK archive assets for a GitHub tag. No Git, registry or release writes."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile

from publish import PACKAGES, ROOT, check, checks, pack, require


def selection(tag):
    groups = checks["GROUPS"]
    versions = {p: json.loads((ROOT / "packages" / p / "package.json").read_text())["version"]
                for p in PACKAGES}
    for name in groups["independent"]:
        if tag == f"{name}-v{versions[name]}":
            return [name]
    require(all(tag == "v" + versions[p] for p in groups["coordinated"]),
            "release tag does not match the coordinated SDK versions")
    return list(PACKAGES)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    selected = selection(args.tag)
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        pack(directory)
        check(directory)
        destination = args.out.resolve()
        destination.mkdir()
        sums = []
        for name in selected:
            archive, = (directory / "sdk").glob(f"klozon-ai-{name}-[0-9]*.tgz")
            shutil.copyfile(archive, destination / archive.name)
            sums.append(hashlib.sha256(archive.read_bytes()).hexdigest() + "  " + archive.name)
        (destination / "SHA256SUMS.txt").write_text("\n".join(sums) + "\n")


if __name__ == "__main__":
    main()
