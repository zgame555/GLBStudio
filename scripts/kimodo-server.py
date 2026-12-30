#!/usr/bin/env python3
"""
Lightweight local/remote HTTP bridge for NVIDIA Kimodo -> GLBStudio.

Requires `nv-tlabs/kimodo` installed in the active Python environment
(Linux / Docker with NVIDIA GPU recommended; set TEXT_ENCODER_DEVICE=cpu for <3GB VRAM).

Usage:
    python scripts/kimodo-server.py --port 7865 --host 127.0.0.1
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MODELS = [
    "Kimodo-SOMA-RP-v1.2",
    "Kimodo-SOMA-RP-ArdyRep-v1.2",
    "Kimodo-SOMA-SEED-v1.1",
    "Kimodo-SMPLX-RP-v1",
]


def _detect_device() -> str:
    try:
        import torch  # type: ignore

        return "cuda" if torch.cuda.is_available() else "cpu"
    except Exception:
        return "unknown"


class KimodoHandler(BaseHTTPRequestHandler):
    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Expose-Headers", "X-Kimodo-Format")

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path.rstrip("/") == "/health":
            payload = json.dumps(
                {
                    "ok": True,
                    "models": MODELS,
                    "device": _detect_device(),
                    "text_encoder_device": os.environ.get("TEXT_ENCODER_DEVICE", "auto"),
                }
            ).encode("utf-8")
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        self.send_response(404)
        self._send_cors()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        if self.path.rstrip("/") != "/generate":
            self.send_response(404)
            self._send_cors()
            self.end_headers()
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception as exc:
            self._send_error_json(400, f"Invalid JSON: {exc}")
            return

        prompt = str(body.get("prompt", "")).strip()
        if not prompt:
            self._send_error_json(400, "Missing prompt")
            return

        model = str(body.get("model", MODELS[0]))
        duration = float(body.get("duration", 4.0))
        seed = int(body.get("seed", 42))
        diffusion_steps = int(body.get("diffusion_steps", 50))
        postprocess = bool(body.get("postprocess", True))

        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "motion.npz"
            cmd = [
                sys.executable,
                "-m",
                "kimodo.scripts.generate",
                prompt,
                "--model",
                model,
                "--duration",
                str(duration),
                "--seed",
                str(seed),
                "--diffusion_steps",
                str(diffusion_steps),
                "--output",
                str(out_path),
            ]
            if not postprocess:
                cmd.append("--no-postprocess")

            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
            except Exception as exc:
                self._send_error_json(500, f"Failed to run Kimodo: {exc}")
                return

            if proc.returncode != 0 or not out_path.exists():
                msg = (proc.stderr or proc.stdout or "Kimodo generation failed")[-1000:]
                self._send_error_json(500, msg)
                return

            data = out_path.read_bytes()
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("X-Kimodo-Format", "npz")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    def _send_error_json(self, status: int, message: str) -> None:
        payload = json.dumps({"ok": False, "error": message}).encode("utf-8")
        self.send_response(status)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, format: str, *args) -> None:
        sys.stderr.write(f"[kimodo-server] {format % args}\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="HTTP bridge server for NVIDIA Kimodo + GLBStudio")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=7865)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), KimodoHandler)
    print(f"Kimodo bridge listening on http://{args.host}:{args.port} (POST /generate, GET /health)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Kimodo bridge.")
        server.server_close()


if __name__ == "__main__":
    main()
