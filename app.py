"""Local HTTP entry point for the GPS teaching simulator."""

import json
import mimetypes
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from gps_simulator.engine import simulate

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "web"
MAX_REQUEST = 65536


class Handler(BaseHTTPRequestHandler):
    def send_data(self, status, content_type, data):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, value):
        self.send_data(status, "application/json; charset=utf-8", json.dumps(value, allow_nan=False).encode("utf-8"))

    def valid_host(self):
        host = self.headers.get("Host", "")
        port = self.server.server_address[1]
        return host in (f"localhost:{port}", f"127.0.0.1:{port}")

    def do_GET(self):
        if not self.valid_host():
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        if path in ("/api/lessons", "/data/lessons.json"):
            self.send_data(200, "application/json; charset=utf-8", (ROOT / "data" / "lessons.json").read_bytes())
            return
        files = {
            "/": "index.html",
            "/app.js": "app.js",
            "/constellation.js": "constellation.js",
            "/globe.js": "globe.js",
            "/earth.png": "earth.png",
            "/experiments.js": "experiments.js",
            "/labs.js": "labs.js",
            "/lesson.js": "lesson.js",
            "/simulator.js": "simulator.js",
            "/style.css": "style.css",
            "/teaching.css": "teaching.css",
        }
        filename = files.get(path)
        slide_match = re.fullmatch(r"/slides/([a-z0-9-]{1,40})\.js", path)
        if filename is None and slide_match and (STATIC / "slides" / f"{slide_match[1]}.js").is_file():
            filename = f"slides/{slide_match[1]}.js"
        if filename is None:
            self.send_error(404)
            return
        content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self.send_data(200, content_type, (STATIC / filename).read_bytes())

    def do_POST(self):
        if not self.valid_host():
            self.send_error(403)
            return
        origin = self.headers.get("Origin")
        if origin and origin not in (f"http://localhost:{self.server.server_address[1]}", f"http://127.0.0.1:{self.server.server_address[1]}"):
            self.send_error(403)
            return
        if urlsplit(self.path).path != "/api/simulate":
            self.send_error(404)
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "Expected application/json."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_REQUEST:
                raise ValueError("Request must be between 1 and 65536 bytes.")
            config = json.loads(self.rfile.read(length))
            if not isinstance(config, dict):
                raise ValueError("Scenario must be a JSON object.")
            result = simulate(config)
            self.send_json(200, result)
        except (ValueError, UnicodeDecodeError) as exc:
            self.send_json(400, {"error": str(exc)})


def main():
    import argparse
    import webbrowser

    parser = argparse.ArgumentParser(description="Run the GPS teaching simulator locally.")
    parser.add_argument("--port", type=int, default=8765, help="Local port (default: 8765)")
    parser.add_argument("--no-browser", action="store_true", help="Do not open a browser")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"GPS simulator running at {url} (Ctrl+C to stop)", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping simulator.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
