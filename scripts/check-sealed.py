"""Read-only checks for coordinated releases. Never builds or publishes packages."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import tarfile
from urllib.error import HTTPError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
GROUPS = json.loads((ROOT / "scripts/sdk-packages.json").read_text())
PACKAGES = tuple(GROUPS["coordinated"] + GROUPS["independent"])


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def check(directory, registry=None):
    require(len(PACKAGES)==len(set(PACKAGES)) and PACKAGES[0]=="core" and "ai-chat" in PACKAGES,
            "invalid release order or missing ai-chat")
    available = {f.parent.name for f in (ROOT/"packages").glob("*/package.json")
                 if not json.loads(f.read_text()).get("private", False)}
    require(set(PACKAGES)==available, "unlisted SDK workspace package")
    manifest = json.loads((directory / "release-manifest.json").read_bytes())
    versions = manifest["plan"]["sdk"]
    require(set(versions) == {"@klozon-ai/" + name for name in PACKAGES}, "SDK inventory drift")
    missing = []
    for name in PACKAGES:
        key = "@klozon-ai/" + name
        version = versions[key]
        require(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version), "invalid SDK version")
        source = json.loads((ROOT / "packages" / name / "package.json").read_bytes())
        require((source["name"], source["version"]) == (key, version), "source version drift " + key)
        rel = f"sdk/klozon-ai-{name}-{version}.tgz"
        path = directory / rel
        require(path.is_file() and not path.is_symlink(), "missing archive " + key)
        raw = path.read_bytes()
        require(hashlib.sha256(raw).hexdigest() == manifest["assets"][rel], "SDK bytes changed " + key)
        with tarfile.open(path) as archive:
            info = json.load(archive.extractfile("package/package.json"))
            require((info["name"], info["version"]) == (key, version), "package identity drift " + key)
            for group in ("dependencies", "optionalDependencies"):
                for dep, spec in info.get(group, {}).items():
                    require(not spec.startswith(("file:", "link:", "workspace:", "/")), "non-portable dependency " + dep)
                    if dep in versions:
                        require(spec == versions[dep], "unexpected SDK dependency " + dep)
            for entry in ("main", "types"):
                require("package/" + info[entry].removeprefix("./") in archive.getnames(), "missing entry point " + key)
        status = "sealed"
        if registry:
            try:
                with urlopen(f"https://registry.npmjs.org/@klozon-ai%2F{name}/{version}", timeout=30) as response:
                    published = json.load(response)
            except HTTPError as err:
                err.close()
                if err.code != 404:
                    raise
                missing.append(key)
                status = "unpublished"
            else:
                digest = "sha512-" + base64.b64encode(hashlib.sha512(raw).digest()).decode()
                require(published["name"] == key and published["version"] == version and
                        published["dist"]["integrity"] == digest, "immutable npm version differs " + key)
                status = "verified on npm"
        print(f"{key}@{version} {status}")
    if registry == "published":
        require(not missing, "unpublished SDK packages: " + ", ".join(missing))
    return missing


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--registry", choices=["availability", "published"])
    args = parser.parse_args()
    check(args.directory, args.registry)
