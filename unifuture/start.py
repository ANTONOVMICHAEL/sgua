"""Start the local UniFuture OS edition with Python 3.9+ (standard library)."""
import argparse
import hashlib
import http.client
import json
import re
import socket
import sys
import webbrowser
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

HOST = "127.0.0.1"
PORT = 8765
IDENTITY_PATH = "/.well-known/unifuture-instance"
ROOT = Path(__file__).resolve().parent
PUBLIC = {
    "index.html", "atlas.html", "mark.svg", "app.webmanifest", "sw.js",
    "icon-192.png", "icon-512.png", "guide/index.html", "tests/browser.html", "tests/browser.js",
    "app.js", "base.css", "data.js", "explorer.js", "explorer.css", "orbit.js", "orbit.css",
    "factors.js", "sector-series.js", "os.css", "os-core.js", "os-app.js", "os-data.js",
    "os-calls.js", "os-diagnosis.js", "os-finance.js", "os-forecast.js", "os-planning.js",
    "os-sectors.js", "os-report.js", "guide/README.md", "guide/MODELS.md",
    "guide/INVENTORY.md", "guide/ACCEPTANCE.md",
}
TYPES = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".md": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json",
}


def public_files(root):
    """Include the launcher's fixed assets and the local PWA icons declared by the app."""
    names = PUBLIC.copy()
    guide = root / "guide"
    if guide.is_dir():
        names.update("guide/" + p.name for p in guide.iterdir()
                     if re.fullmatch(r"[a-zA-Z0-9._-]+[.]md", p.name))
    manifest = root / "app.webmanifest"
    if manifest.is_file():
        for icon in json.loads(manifest.read_text(encoding="utf-8")).get("icons", []):
            pathname = icon["src"].removeprefix("./")
            parts = pathname.split("/")
            if (1 <= len(parts) <= 2 and all(p not in ("", ".", "..") for p in parts)
                    and all(c.isascii() and (c.isalnum() or c in "-_./") for c in pathname)
                    and Path(pathname).suffix in (".png", ".svg")):
                names.add(pathname)
    return {name for name in names if (root / name).is_file()
            and (root / name).resolve() == (root / name)}


def identity(root, files):
    digest = hashlib.sha256()
    digest.update(str(root.resolve()).encode("utf-8"))
    for name in sorted(files):
        digest.update(name.encode("ascii"))
        digest.update(hashlib.sha256((root / name).read_bytes()).digest())
    return {"application": "UniFuture OS", "protocol": 1, "installation": digest.hexdigest()}


class LocalServer(ThreadingHTTPServer):
    # Windows permits an ambiguous second listener with SO_REUSEADDR.
    allow_reuse_address = not hasattr(socket, "SO_EXCLUSIVEADDRUSE")

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class LocalHandler(BaseHTTPRequestHandler):
    server_version = "UniFutureLocal/1"

    def __init__(self, *args, root, files, instance, **kwargs):
        self.root, self.files, self.instance = root, files, instance
        super().__init__(*args, **kwargs)

    def serve(self, head=False):
        if self.headers.get("Host") != "{}:{}".format(HOST, self.server.server_port):
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        if path == IDENTITY_PATH:
            data = json.dumps(self.instance, separators=(",", ":")).encode("ascii")
            mime = "application/json"
        else:
            name = "index.html" if path == "/" else path[1:] if path.startswith("/") else ""
            if name not in self.files:
                self.send_error(404)
                return
            full = self.root / name
            if full.resolve() != full or not full.is_file():
                self.send_error(404)
                return
            try:
                data = full.read_bytes()
            except OSError:
                self.send_error(404)
                return
            mime = TYPES[full.suffix]
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'")
        self.end_headers()
        if not head:
            self.wfile.write(data)

    def do_GET(self):
        self.serve()

    def do_HEAD(self):
        self.serve(head=True)

    def log_message(self, fmt, *args):
        pass


def matches_running(expected, port=PORT):
    connection = http.client.HTTPConnection(HOST, port, timeout=1.5)
    try:
        connection.request("GET", IDENTITY_PATH)
        response = connection.getresponse()
        if response.status != 200 or response.getheader("Content-Type") != "application/json":
            return False
        return json.loads(response.read(1025)) == expected
    except (OSError, ValueError, UnicodeError, http.client.HTTPException):
        return False
    finally:
        connection.close()


def open_page(url, no_browser):
    print("UniFuture OS: " + url, flush=True)
    if not no_browser:
        try:
            if not webbrowser.open(url, new=2):
                print("Открой указанный адрес в браузере.")
        except (webbrowser.Error, OSError):
            print("Открой указанный адрес в браузере.")


def run(no_browser=False):
    files = public_files(ROOT)
    if not {"index.html", "os-core.js", "os-app.js", "data.js"}.issubset(files):
        print("Распакуй рабочий комплект целиком и запусти start.py рядом с index.html.", file=sys.stderr)
        return 2
    expected = identity(ROOT, files)
    handler = partial(LocalHandler, root=ROOT, files=files, instance=expected)
    url = "http://{}:{}/".format(HOST, PORT)
    try:
        server = LocalServer((HOST, PORT), handler)
    except OSError as error:
        if matches_running(expected):
            open_page(url, no_browser)
            return 0
        print("Порт {} недоступен. Закрой процесс на этом порту или предыдущую версию UniFuture OS и повтори запуск. {}".format(PORT, error), file=sys.stderr)
        return 1
    with server:
        open_page(url, no_browser)
        print("Для завершения нажми Ctrl+C в этом окне.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            return 0
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Локальный запуск UniFuture OS")
    parser.add_argument("--no-browser", action="store_true", help="показать адрес без открытия окна браузера")
    sys.exit(run(parser.parse_args().no_browser))
