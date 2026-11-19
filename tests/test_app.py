import http.client
import json
import threading
import unittest
from http.server import ThreadingHTTPServer

from app import Handler


class ApplicationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1], timeout=5)
        try:
            connection.request(method, path, body=body, headers=headers or {})
            response = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    def test_simulation_and_invalid_scenario(self):
        status, body = self.request("POST", "/api/simulate", "{}", {"Content-Type": "application/json"})
        self.assertEqual(status, 200)
        self.assertIn("satellites", json.loads(body))
        status, body = self.request("POST", "/api/simulate", "[]", {"Content-Type": "application/json"})
        self.assertEqual(status, 400)
        self.assertIn("error", json.loads(body))
        status, body = self.request("POST", "/api/simulate", '{"seed": ' + "9" * 400 + "}", {"Content-Type": "application/json"})
        self.assertEqual(status, 400)
        self.assertIn("error", json.loads(body))

    def test_cross_origin_and_unknown_host_rejected(self):
        status, _ = self.request("POST", "/api/simulate", "{}", {"Content-Type": "application/json", "Origin": "https://example.com"})
        self.assertEqual(status, 403)
        status, _ = self.request("GET", "/", headers={"Host": "example.com"})
        self.assertEqual(status, 403)

    def test_lessons_support_exercises_and_quizzes(self):
        status, body = self.request("GET", "/api/lessons")
        self.assertEqual(status, 200)
        lessons = json.loads(body)
        self.assertGreater(len(lessons), 0)
        self.assertEqual(len({lesson["id"] for lesson in lessons}), len(lessons))
        for lesson in lessons:
            self.assertTrue(lesson["sections"])
            self.assertTrue(lesson["exercise"])
            self.assertIn(lesson["quiz"]["answer"], range(len(lesson["quiz"]["choices"])))

    def test_static_site_assets_are_available(self):
        for path in ("/", "/app.js", "/simulator.js", "/labs.js", "/experiments.js", "/style.css", "/teaching.css", "/data/lessons.json"):
            with self.subTest(path=path):
                status, body = self.request("GET", path)
                self.assertEqual(status, 200)
                self.assertTrue(body)


if __name__ == "__main__":
    unittest.main()
