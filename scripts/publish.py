"""Use the same sealed artifacts for dry run, npm release and readback."""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import subprocess
import tempfile
import time

checks = runpy.run_path(str(Path(__file__).with_name("check-sealed.py")))
PACKAGES = checks["PACKAGES"]
ROOT = checks["ROOT"]
check = checks["check"]
require = checks["require"]
REGISTRY = "https://registry.npmjs.org"


def pack(directory):
    """Standalone dry run. The resulting inventory is not release authorization."""
    subprocess.run(["pnpm", "--filter", "@klozon-ai/core", "build"], cwd=ROOT, check=True)
    for step in ("build", "typecheck", "test"):
        subprocess.run(["pnpm", step], cwd=ROOT, check=True)
    dst = directory / "sdk"
    dst.mkdir()
    versions, assets = {}, {}
    for name in PACKAGES:
        package = ROOT / "packages" / name
        info = json.loads((package / "package.json").read_text())
        versions[info["name"]] = info["version"]
        subprocess.run(["pnpm", "pack", "--pack-destination", str(dst)], cwd=package, check=True)
    for file in dst.glob("*.tgz"):
        assets["sdk/" + file.name] = hashlib.sha256(file.read_bytes()).hexdigest()
    (directory / "release-manifest.json").write_text(json.dumps({"plan": {"sdk": versions}, "assets": assets}))


def release(directory, confirm, run=subprocess.run):
    raw = (directory / "release-manifest.json").read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if confirm is None:
        check(directory)
        print("Dry run only. Manifest SHA-256", digest)
        return
    require(confirm == digest, "review --dry-run --sealed and confirm its exact manifest SHA-256")
    manifest = json.loads(raw)
    require(manifest.get("identity") and manifest.get("commits", {}).get("klozon"), "expected sealed distribution")
    # Fail before the first write if ANY package is incomplete or conflicts.
    missing = check(directory, "availability")
    for key in missing:
        name = key.split("/")[1]
        version = manifest["plan"]["sdk"][key]
        path = directory / "sdk" / f"klozon-ai-{name}-{version}.tgz"
        require(hashlib.sha256(path.read_bytes()).hexdigest() == manifest["assets"]["sdk/" + path.name],
                "archive changed since verification")
        run(["npm", "publish", str(path), "--access", "public", "--ignore-scripts",
             "--registry", REGISTRY], cwd=ROOT, check=True)
    # Only retry readback. Never replay an uncertain publish.
    for delay in (0, 3, 8, 15):
        if delay:
            time.sleep(delay)
        if not check(directory, "availability"):
            print("Verified all SDK packages including ai-chat")
            return
    raise RuntimeError("npm readback incomplete. Check registry state before resuming.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--publish-sealed", type=Path, metavar="DIR")
    parser.add_argument("--sealed", type=Path, metavar="DIR")
    parser.add_argument("--confirm", metavar="SHA256")
    args = parser.parse_args()
    if args.publish_sealed:
        if args.sealed or not args.confirm:
            parser.error("--publish-sealed requires --confirm SHA256 and no --sealed argument")
        release(args.publish_sealed.resolve(), args.confirm)
    elif args.confirm:
        parser.error("--dry-run cannot confirm publication")
    elif args.sealed:
        release(args.sealed.resolve(), None)
    else:
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            pack(directory)
            release(directory, None)


if __name__ == "__main__":
    main()
