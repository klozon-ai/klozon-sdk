"""Exercise both release modes without any registry calls or actual publishing."""
import base64
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
import tarfile
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import publish

selection = runpy.run_path(str(Path(__file__).with_name("release-assets.py")))["selection"]


class PublishTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder = Path(self.tmp.name)
        (self.folder/"sdk").mkdir()
        self.versions = {}
        self.local = {}
        self.remote = {}
        self.writes = []
        self.assets = {}
        for name in publish.PACKAGES:
            src = json.loads((publish.ROOT/"packages"/name/"package.json").read_text())
            key, version = src["name"], src["version"]
            self.versions[key] = version
            info = dict(name=key, version=version, main="dist/index.js", types="dist/index.d.ts")
            archive = self.folder/"sdk"/f"klozon-ai-{name}-{version}.tgz"
            with tarfile.open(archive, "w:gz") as tf:
                for filename, data in (("package.json", json.dumps(info).encode()), ("dist/index.js", b""), ("dist/index.d.ts", b"")):
                    member = tarfile.TarInfo("package/"+filename)
                    member.size = len(data)
                    tf.addfile(member, io.BytesIO(data))
            self.local[key] = archive
            self.assets["sdk/"+archive.name] = hashlib.sha256(archive.read_bytes()).hexdigest()
        self.manifest = self.folder/"release-manifest.json"
        self.manifest.write_text(json.dumps(dict(identity="test", commits={"klozon":"fixture"},
                                                 plan={"sdk": self.versions}, assets=self.assets)))
        self.digest = hashlib.sha256(self.manifest.read_bytes()).hexdigest()
        for ctx in (patch.dict(publish.check.__globals__, {"urlopen":self.registry}),
                    patch.object(publish.time, "sleep"), redirect_stdout(io.StringIO())):
            ctx.__enter__()
            self.addCleanup(ctx.__exit__, None, None, None)

    def registry(self, url, timeout):
        key, version = url.split("/")[-2:]
        key = key.replace("%2F", "/")
        if key not in self.remote:
            raise HTTPError(url, 404, "not published", {}, None)
        digest = base64.b64encode(hashlib.sha512(self.remote[key]).digest()).decode()
        return io.StringIO(json.dumps(dict(name=key,version=version,dist=dict(integrity="sha512-"+digest))))

    def write(self, command, **kw):
        self.assertEqual(command[:2], ["npm","publish"])
        self.assertIn("--ignore-scripts",command)
        archive = Path(command[2])
        key = next(k for k,v in self.local.items() if v==archive)
        self.assertNotIn(key,self.remote)
        self.writes.append(key)
        self.remote[key] = archive.read_bytes()

    def release(self, writer=None):
        publish.release(self.folder, self.digest, writer or self.write)

    def test_all_seven_once_and_ordered(self):
        self.release()
        self.assertEqual(len(self.writes),7)
        self.assertEqual(self.writes[0],"@klozon-ai/core")
        self.assertIn("@klozon-ai/ai-chat", self.writes)
        self.release()
        self.assertEqual(len(self.writes),7)

    def test_resume_missing_chat_only(self):
        self.remote.update({k:v.read_bytes() for k,v in self.local.items() if k!="@klozon-ai/ai-chat"})
        self.release()
        self.assertEqual(self.writes,["@klozon-ai/ai-chat"])

    def test_conflicting_chat_stops_before_any_write(self):
        self.remote["@klozon-ai/ai-chat"] = b"conflicting bytes"
        with self.assertRaisesRegex(ValueError,"immutable"):
            self.release()
        self.assertFalse(self.writes)

    def test_dry_run_digest_and_missing_chat(self):
        publish.release(self.folder,None,self.write)
        with self.assertRaisesRegex(ValueError,"confirm"):
            publish.release(self.folder,"wrong",self.write)
        self.local["@klozon-ai/ai-chat"].unlink()
        with self.assertRaisesRegex(ValueError,"missing archive"):
            self.release()
        self.assertFalse(self.writes)

    def test_failed_readback_never_republishes(self):
        def losing_writer(command, **kw):
            self.writes.append(command[2])
        with self.assertRaisesRegex(RuntimeError, "incomplete"):
            self.release(losing_writer)
        self.assertEqual(len(self.writes),len(set(self.writes)))

    def test_uncertain_failure_stops_until_readback(self):
        def fail_after_write(command, **kw):
            self.write(command, **kw)
            raise subprocess.CalledProcessError(1,command)
        with self.assertRaises(subprocess.CalledProcessError):
            self.release(fail_after_write)
        self.assertEqual(len(self.writes),1)
        self.release()
        self.assertEqual(len(self.writes),7)

    def test_github_inventory_and_independent_tag(self):
        self.assertEqual(selection("v"+self.versions["@klozon-ai/core"]),list(publish.PACKAGES))
        self.assertEqual(selection("ai-chat-v"+self.versions["@klozon-ai/ai-chat"]),["ai-chat"])
        with self.assertRaises(ValueError):
            selection("v0.0.0")


if __name__=="__main__":
    unittest.main()
