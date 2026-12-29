"""The converter's one route: POST /convert, an Office file in, a PDF out.

It keeps nothing, holds no secret and can reach nothing: production runs it
with no way out to the internet, and only the API may call it
(scripts/ci/deploy-office-converter.mjs). It never logs a file's name or
content, because it is never told the name.

One copy converts many chapters' files, one after another, and a file made to
attack LibreOffice could leave a program behind to read the next. So each is
converted as CONVERTER_USER, who can touch nothing of this server's, and
nothing that user started or wrote outlives the conversion.

The answers the API reads (office-converter.client.ts):
  200  the PDF
  422  {"reason": ...}: this file won't convert, however often it is asked
       (unreadable, too_long, too_big, too_slow)
  5xx  something of ours failed: worth asking again
"""

import json
import os
import pwd
import re
import shutil
import signal
import stat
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
CONVERTER_USER = pwd.getpwnam("nobody")
CLEAR_SECONDS = 5
# Where any user may write.
SHARED_FOLDERS = ("/tmp", "/var/tmp", "/dev/shm", "/run/lock")
REASONS = {code: reason for reason, code in EXITS.items()}


def left_running():
    """The programs CONVERTER_USER still has."""
    pids = []
    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        try:
            with open("/proc/%s/status" % entry) as file:
                status = file.read()
        except OSError:
            continue
        # A zombie has ended already.
        if re.search(r"^Uid:.*\b%d\b" % CONVERTER_USER.pw_uid, status, re.M) and not re.search(r"^State:\s+Z", status, re.M):
            pids.append(int(entry))
    return pids


def clear_up_programs():
    """Ends all that a conversion started."""
    deadline = time.monotonic() + CLEAR_SECONDS
    while True:
        pids = left_running()
        if not pids:
            break
        if time.monotonic() > deadline:
            # Cloud Run starts a clean copy in this one's place.
            print(json.dumps({"severity": "ERROR", "message": "a conversion would not end"}), flush=True)
            os._exit(1)
        for pid in pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        time.sleep(0.01)
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass


def clear_up_files(work):
    """Removes all that a conversion wrote."""
    shutil.rmtree(work, ignore_errors=True)
    for folder in SHARED_FOLDERS:
        if not os.path.isdir(folder):
            continue
        for entry in os.scandir(folder):
            if entry.stat(follow_symlinks=False).st_uid != CONVERTER_USER.pw_uid:
                continue
            if entry.is_dir(follow_symlinks=False):
                shutil.rmtree(entry.path, ignore_errors=True)
            else:
                os.unlink(entry.path)


def read_made(path, limit):
    """What a conversion wrote at `path`, or None. Never follows a link: this server may read more than it could."""
    try:
        file = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        return None
    with os.fdopen(file, "rb") as made:
        if not stat.S_ISREG(os.fstat(file).st_mode):
            return None
        return made.read(limit)


def convert(data, kind):
    """(status, body, cause): the PDF, or the reason there is none."""
    work = tempfile.mkdtemp(prefix="office-")
    try:
        source, target, errors = (os.path.join(work, name) for name in ("file." + kind, "out.pdf", "errors"))
        with open(source, "wb") as file:
            file.write(data)
        os.chmod(source, 0o644)
        os.chown(work, CONVERTER_USER.pw_uid, CONVERTER_USER.pw_gid)
        with open(errors, "wb") as stderr:
            process = subprocess.Popen(
                [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert.py"), source, target, work],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=stderr,
                start_new_session=True,
                user=CONVERTER_USER.pw_uid,
                group=CONVERTER_USER.pw_gid,
                extra_groups=[],
                env={"PATH": os.environ["PATH"], "HOME": work},
            )
        try:
            code = process.wait(CONVERT_SECONDS)
        except subprocess.TimeoutExpired:
            code = None
            process.kill()
            process.wait()
        # Before its PDF is read, so nothing can still be writing to it.
        clear_up_programs()
        if code is None:
            return 422, "too_slow", None
        if code in REASONS:
            return 422, REASONS[code], None
        pdf = read_made(target, MAX_BYTES + 1)
        # LibreOffice can end without an error and without a PDF.
        if code != 0 or not pdf:
            # The kind of error alone: the rest could quote the file.
            kinds = re.findall(rb"^([\w.]+)(?::|$)", read_made(errors, 65536) or b"", re.M)
            return 500, "failed", kinds[-1].decode() if kinds else "exit %d" % code
        if len(pdf) > MAX_BYTES:
            return 422, "too_big", None
        return 200, pdf, None
    finally:
        clear_up_files(work)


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
        status, result, cause = convert(data, kind)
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
                    **({"cause": cause} if cause else {}),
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
