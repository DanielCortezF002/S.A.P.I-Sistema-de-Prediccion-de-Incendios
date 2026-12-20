import json
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import ProxyHandler, build_opener

from demo_sintetica.servidor import make_server


TOP_FIVE = ["SIM-017", "SIM-004", "SIM-026", "SIM-033", "SIM-011"]


class DemoTests(unittest.TestCase):
    def setUp(self):
        self.server = make_server()
        self.addCleanup(self.server.server_close)
        worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(self.server.shutdown)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        self.client = build_opener(ProxyHandler({}))

    def get(self, path):
        return self.client.open(self.url + path, timeout=5)

    def test_fixed_ranking_and_top_five(self):
        with self.get("/api/demo/ranking") as response:
            ranking = json.load(response)
        with self.get("/api/demo/ranking") as response:
            self.assertEqual(json.load(response), ranking)
        self.assertEqual(ranking["scenario"], "simulacion")
        self.assertEqual(ranking["score_semantics"], "relative_rank")
        self.assertIs(ranking["scientific_model_validation"], False)
        cells = ranking["cells"]
        self.assertEqual(len({cell["cell_id"] for cell in cells}), 50)
        self.assertEqual(len({(cell["row"], cell["column"]) for cell in cells}), 50)
        self.assertEqual([cell["rank"] for cell in cells], list(range(1, 51)))
        scores = [cell["score"] for cell in cells]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertEqual([cell["cell_id"] for cell in cells[:5]], TOP_FIVE)
        self.assertEqual([cell["display_rank"] for cell in cells[:5]], [1, 2, 3, 3, 5])
        self.assertEqual([cell["tie_group_size"] for cell in cells[:5]], [1, 1, 2, 2, 1])

    def test_http_exposes_only_demo_resources(self):
        with self.get("/") as response:
            self.assertIn("default-src 'none'", response.headers["Content-Security-Policy"])
            self.assertIn("Demostración sintética", response.read().decode("utf-8"))
        for path in ["/demo.css", "/demo.js"]:
            with self.get(path) as response:
                self.assertEqual(response.status, 200)
        for path in ["/api/v1/ranking", "/models/private.pkl", "/.env", "/../README.md"]:
            with self.assertRaises(HTTPError) as raised:
                self.get(path)
            with raised.exception:
                self.assertEqual(raised.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
