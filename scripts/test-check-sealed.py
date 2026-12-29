"""Exercise registry states without contacting npm or uploading archives."""
import base64
import hashlib
import io
import json
from pathlib import Path
import runpy
import sys
import unittest
from contextlib import redirect_stdout
from urllib.error import HTTPError
from unittest.mock import patch

verify = runpy.run_path(str(Path(__file__).with_name("check-sealed.py")))["check"]


class RegistryChecks(unittest.TestCase):
    def check(self, response, mode):
        with patch.dict(verify.__globals__, {"urlopen": response}), redirect_stdout(io.StringIO()):
            verify(folder, mode)

    def test_unpublished_does_not_mean_published(self):
        def missing(url, timeout):
            raise HTTPError(url, 404, "not found", {}, None)
        self.check(missing, "availability")
        with self.assertRaisesRegex(ValueError, "unpublished"):
            self.check(missing, "published")

    def test_different_integrity_blocks_both_modes(self):
        def record(url, timeout):
            name, version = url.split("/")[-2:]
            name = name.split("%2F")[-1]
            raw = (folder / "sdk" / f"klozon-ai-{name}-{version}.tgz").read_bytes()
            if changed and name == "ai-chat":
                raw += b"changed"
            integrity = "sha512-" + base64.b64encode(hashlib.sha512(raw).digest()).decode()
            return io.StringIO(json.dumps(dict(name="@klozon-ai/" + name, version=version,
                                               dist=dict(integrity=integrity))))
        changed = False
        self.check(record, "published")
        changed = True
        for mode in ("availability", "published"):
            with self.assertRaisesRegex(ValueError, "immutable npm version differs"):
                self.check(record, mode)


if __name__ == "__main__":
    folder = Path(sys.argv.pop(1))
    unittest.main()
