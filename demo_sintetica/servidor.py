"""Demostración local con un doble HTTP que entrega solo valores inventados."""

import argparse
from collections import Counter
from functools import partial
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.parse import urlsplit


STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/demo.js": ("demo.js", "text/javascript; charset=utf-8"),
    "/demo.css": ("demo.css", "text/css; charset=utf-8"),
}


def ranking():
    """Asigna valores fijos para mostrar un Top 5 y un empate reproducible."""
    scores = {number: 60 - number for number in range(1, 51)}
    scores.update({17: 92, 4: 87, 26: 83, 33: 83, 11: 76})
    ordered = sorted(scores, key=lambda number: (-scores[number], number))
    group_sizes = Counter(scores.values())
    first_rank = {}
    cells = []
    for rank, number in enumerate(ordered, start=1):
        score = scores[number]
        cells.append({
            "cell_id": f"SIM-{number:03}",
            "score": score / 100,
            "rank": rank,
            "display_rank": first_rank.setdefault(score, rank),
            "tie_group_size": group_sizes[score],
            "row": (number - 1) // 10,
            "column": (number - 1) % 10,
        })
    return {
        "scenario": "simulacion",
        "score_semantics": "relative_rank",
        "scientific_model_validation": False,
        "cells": cells,
    }


class DemoHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/demo/ranking":
            self.send_content(json.dumps(ranking()).encode("utf-8"), "application/json")
        elif path in self.assets:
            payload, content_type = self.assets[path]
            self.send_content(payload, content_type)
        else:
            self.send_error(404)

    def send_content(self, body, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; "
            "connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        )
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        """Evita registrar URLs, parámetros y datos de petición."""

    def __init__(self, *args, assets, **kwargs):
        self.assets = assets
        super().__init__(*args, **kwargs)


def make_server(port=0):
    directory = Path(__file__).resolve().parent
    assets = {
        path: ((directory / filename).read_bytes(), content_type)
        for path, (filename, content_type) in STATIC_FILES.items()
    }
    return ThreadingHTTPServer(("127.0.0.1", port), partial(DemoHandler, assets=assets))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    with make_server(args.port) as server:
        print(f"Demostración sintética: http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
