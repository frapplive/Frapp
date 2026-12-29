"""Proves an image of the converter turns real files into the right pages.

Run it inside the image, with no network, as production runs it:

  docker run --rm --network none -v "$PWD:/check:ro" <image> python3 /check/check.py

samples/ is made up: no chapter's file is in it.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

SAMPLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "samples")
# A page count stands for what a reader sees: a hidden sheet or slide adds a
# page, and a wide sheet cut across pages adds several.
EXPECTED = {
    "two-pages.docx": 2,
    "two-pages.doc": 2,
    "two-sheets-and-a-hidden-one.xlsx": 2,
    "two-sheets-and-a-hidden-one.xls": 2,
    "three-slides-and-a-hidden-one.pptx": 3,
    "three-slides-and-a-hidden-one.ppt": 3,
    "502-pages.docx": "too_long",
    "cut-short.docx": "unreadable",
    # LibreOffice opens this one as text: a page of raw bytes, were it let.
    "cut-short.xls": "unreadable",
    "locked.xlsx": "unreadable",
    "locked.docx": "unreadable",
}


def ask(name):
    with open(os.path.join(SAMPLES, name), "rb") as file:
        data = file.read()
    request = urllib.request.Request(
        "http://127.0.0.1:8080/convert", data=data, headers={"X-File-Type": name.rsplit(".", 1)[1]}
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as answer:
            return len(re.findall(rb"/Type ?/Page\b", answer.read()))
    except urllib.error.HTTPError as refused:
        return json.loads(refused.read())["reason"]


def nothing_outlives_a_conversion():
    """A program and a file that a hostile file left behind are gone once the next is converted."""
    left = subprocess.Popen(["sleep", "600"], user="nobody", group="nogroup", extra_groups=[], start_new_session=True)
    planted = "/tmp/planted"
    with open(planted, "w"):
        pass
    shutil.chown(planted, "nobody", "nogroup")
    ask("two-pages.docx")
    ended = left.poll() is not None
    left.kill()
    return ended and not os.path.exists(planted)


def main():
    server = subprocess.Popen([sys.executable, "/app/server.py"])
    try:
        time.sleep(1)
        wrong = 0
        for name, expected in EXPECTED.items():
            got = ask(name)
            wrong += got != expected
            print("ok" if got == expected else "WRONG, expected %s:" % expected, name, got)
        if not nothing_outlives_a_conversion():
            wrong += 1
            print("WRONG: a program or a file outlived a conversion")
        left = [entry for entry in os.listdir("/tmp") if entry.startswith("office-")]
        if left:
            wrong += 1
            print("WRONG: files were left behind", left)
        return 1 if wrong else 0
    finally:
        server.kill()


if __name__ == "__main__":
    sys.exit(main())
