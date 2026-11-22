import io
import unittest
from types import SimpleNamespace

from app import Handler


class InMemoryRequest:
    def __init__(self, path):
        self.input = io.BytesIO(
            f"GET {path} HTTP/1.1\r\nHost: localhost:8765\r\n\r\n".encode("ascii")
        )
        self.output = bytearray()

    def makefile(self, mode, *args):
        return self.input

    def sendall(self, data):
        self.output.extend(data)


class StaticAssetsTests(unittest.TestCase):
    def test_globe_assets_are_served_with_correct_types(self):
        server = SimpleNamespace(server_address=("127.0.0.1", 8765))
        for path, content_type in (
            ("/globe.js", b"javascript"),
            ("/constellation.js", b"javascript"),
            ("/earth.png", b"image/png"),
        ):
            with self.subTest(path=path):
                request = InMemoryRequest(path)
                Handler(request, ("127.0.0.1", 0), server)
                headers, body = bytes(request.output).split(b"\r\n\r\n", 1)
                self.assertIn(b"200 OK", headers)
                self.assertIn(content_type, headers)
                self.assertTrue(body)
                if path.endswith(".png"):
                    self.assertTrue(body.startswith(b"\x89PNG\r\n\x1a\n"))


if __name__ == "__main__":
    unittest.main()
