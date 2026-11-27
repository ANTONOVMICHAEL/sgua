"""Execute with python tests/launcher.py, from any working directory."""
import contextlib
import io
import http.client
import json
import re
import sys
import tempfile
import threading
import unittest
from functools import partial
from pathlib import Path
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import start


class LocalLaunchTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        for name in ("index.html", "os-app.js", "os-core.js", "data.js", "my-data.json"):
            (self.root / name).write_text(name, encoding="utf-8")
        files = start.public_files(self.root)
        self.identity = start.identity(self.root, files)
        self.server = start.LocalServer((start.HOST, 0), partial(
            start.LocalHandler, root=self.root, files=files, instance=self.identity))
        self.port = self.server.server_port
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02})
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()

    def request(self, path, method="GET", headers=None):
        with_connection = http.client.HTTPConnection(start.HOST, self.port, timeout=2)
        try:
            with_connection.request(method, path, headers=headers or {})
            response = with_connection.getresponse()
            return response.status, response.read(), dict(response.getheaders())
        finally:
            with_connection.close()

    def test_static_scope_and_content_type(self):
        self.assertEqual(self.request("/")[1], b"index.html")
        self.assertEqual(self.request("/os-app.js")[2]["Content-Type"], "text/javascript; charset=utf-8")
        self.assertEqual(self.request("/os-app.js", "HEAD")[1], b"")
        self.assertEqual(self.request("/my-data.json")[0], 404)
        self.assertEqual(self.request("/tests/launcher.py")[0], 404)
        self.assertEqual(self.request("/index.html", "POST")[0], 501)

    def test_app_pwa_docs_and_browser_checks_are_served(self):
        names = start.public_files(start.ROOT)
        for file in ("index.html", "atlas.html", "tests/browser.html"):
            page = (start.ROOT / file).read_text(encoding="utf-8")
            for src in re.findall(r'(?:src|href)="([^"]+)"', page):
                if src.startswith("#") or "://" in src:
                    continue
                from os.path import normpath
                target = Path(normpath(Path(file).parent / src)).as_posix()
                if (start.ROOT / target).is_file():
                    self.assertIn(target, names)
        for path in start.ROOT.glob("guide/*.md"):
            self.assertIn("guide/" + path.name, names)
        for file in ("sw.js", "app.webmanifest", "icon-192.png", "icon-512.png", "guide/index.html",
                     "tests/browser.js", "tests/browser.html"):
            self.assertIn(file, start.PUBLIC)
            if (start.ROOT / file).is_file():
                self.assertIn(file, names)

    def test_local_identity_and_wrong_host(self):
        self.assertEqual(json.loads(self.request(start.IDENTITY_PATH)[1]), self.identity)
        self.assertTrue(start.matches_running(self.identity, self.port))
        self.assertFalse(start.matches_running({"application": "Other"}, self.port))
        self.assertEqual(self.request("/", headers={"Host": "invalid.example"})[0], 403)

    def test_distinct_installations_or_new_build_do_not_reuse_server(self):
        self.assertNotEqual(start.identity(start.ROOT, start.public_files(start.ROOT)), self.identity)
        (self.root / "os-app.js").write_text("revision", encoding="utf-8")
        self.assertFalse(start.matches_running(start.identity(self.root, start.public_files(self.root)), self.port))

    def test_launcher_refuses_another_application_at_stable_port(self):
        with patch.object(start, "PORT", self.port), patch.object(start, "matches_running", return_value=False), patch.object(start, "open_page") as open_page:
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(start.run(no_browser=True), 1)
            open_page.assert_not_called()


if __name__ == "__main__":
    unittest.main()
