"""The converter's one route: POST /convert, an Office file in, a PDF out.

It keeps nothing, holds no secret and can reach nothing: production runs it
with no way out to the internet, and only the API may call it
(scripts/ci/deploy-office-converter.mjs). It never logs a file's name or
content, because it is never told the name.

The answers the API reads (office-converter.client.ts):
  200  the PDF
  422  {"reason": ...}: this file won't convert, however often it is asked
       (unreadable, too_long, too_big, too_slow)
  5xx  something of ours failed: worth asking again
"""

import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

from convert import EXITS

# The types Documents takes (packages/validation/src/upload-allowlists.ts).
TYPES = {"docx", "xlsx", "pptx", "doc", "xls", "ppt"}
# Documents' own limit, for the file and for the copy stored beside it.
MAX_BYTES = 25 * 1024 * 1024
CONVERT_SECONDS = int(os.environ.get("CONVERT_SECONDS", "45"))
REASONS = {code: reason for reason, code in EXITS.items()}


def convert(data, kind):
    """(status, body): the PDF, or the reason there is none."""
    work = tempfile.mkdtemp(prefix="office-")
    try:
        source, target = os.path.join(work, "file." + kind), os.path.join(work, "out.pdf")
        with open(source, "wb") as file:
            file.write(data)
        # Its own process group, so LibreOffice goes with it.
        process = subprocess.Popen(
            [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert.py"), source, target, work],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
            env={"PATH": os.environ["PATH"], "HOME": work},
        )
        try:
            code = process.wait(CONVERT_SECONDS)
        except subprocess.TimeoutExpired:
            return 422, "too_slow"
        finally:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
        if code in REASONS:
            return 422, REASONS[code]
        # LibreOffice can end without an error and without a PDF.
        if code != 0 or not os.path.exists(target):
            return 500, "failed"
        if os.path.getsize(target) > MAX_BYTES:
            return 422, "too_big"
        with open(target, "rb") as file:
            return 200, file.read()
    finally:
        shutil.rmtree(work, ignore_errors=True)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        started = time.monotonic()
        kind = self.headers.get("X-File-Type", "")
        length = self.headers.get("Content-Length", "")
        if self.path != "/convert":
            return self.answer(404, "not_found")
        if kind not in TYPES or not length.isdigit():
            return self.answer(400, "bad_request")
        if int(length) > MAX_BYTES:
            return self.answer(413, "too_big")
        data = self.rfile.read(int(length))
        status, result = convert(data, kind)
        self.answer(status, result)
        print(
            json.dumps(
                {
                    "severity": "INFO" if status < 500 else "ERROR",
                    "message": "convert",
                    "type": kind,
                    "kilobytes": len(data) // 1024,
                    "milliseconds": round((time.monotonic() - started) * 1000),
                    "result": "pdf" if status == 200 else result,
                }
            ),
            flush=True,
        )

    def answer(self, status, result):
        pdf = status == 200
        body = result if pdf else json.dumps({"reason": result}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/pdf" if pdf else "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    # One at a time: Cloud Run starts another copy for a second file.
    HTTPServer(("", int(os.environ.get("PORT", "8080"))), Handler).serve_forever()
