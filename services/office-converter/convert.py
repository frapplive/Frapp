"""Turns one Word, Excel or PowerPoint file into a PDF with LibreOffice.

usage: python3 convert.py <file> <pdf> <empty work folder>

server.py runs it once per file, as an account that owns nothing else. It prints nothing on success. A refusal exits with one of
EXITS, which server.py turns into the answer the API gets.
"""

import os
import subprocess
import sys
import time

import uno
from com.sun.star.beans import PropertyValue
from com.sun.star.lang import DisposedException

EXITS = {"unreadable": 10, "too_long": 11}
# A 20,000-row spreadsheet is 477 pages and takes 10 seconds.
MAX_PAGES = 500
# A sheet with more columns than this is printed on its side.
PORTRAIT_COLUMNS = 8
START_SECONDS = 20
# What LibreOffice falls back to for a file it can't recognise: it "opens" as
# pages of its raw bytes.
AS_PLAIN_TEXT = {"Text", "Text (encoded)", "Text - txt - csv (StarCalc)"}


def prop(name, value):
    made = PropertyValue()
    made.Name, made.Value = name, value
    return made


def refuse(reason):
    print(reason, file=sys.stderr)
    sys.stderr.flush()
    # Not sys.exit: LibreOffice may be stuck, and server.py ends whatever is
    # left running.
    os._exit(EXITS[reason])


def start_office(work):
    """LibreOffice with a profile of its own, answering on a named pipe."""
    pipe = "frapp%d" % os.getpid()
    process = subprocess.Popen(
        [
            "soffice",
            "-env:UserInstallation=file://%s/profile" % work,
            "--headless",
            "--norestore",
            "--nologo",
            "--accept=pipe,name=%s;urp;" % pipe,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    resolver = uno.getComponentContext().ServiceManager.createInstance("com.sun.star.bridge.UnoUrlResolver")
    deadline = time.monotonic() + START_SECONDS
    while True:
        try:
            context = resolver.resolve("uno:pipe,name=%s;urp;StarOffice.ComponentContext" % pipe)
            break
        except Exception:
            # A stopped LibreOffice, or one that never answers, is our fault
            # and not the file's: a plain failure, which the API may retry.
            if process.poll() is not None or time.monotonic() > deadline:
                raise
            time.sleep(0.05)
    return context.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", context)


def fit_sheets(document):
    """Every sheet a reader would see, as wide as the page.

    Excel's own page setup cuts a wide sheet across several pages. LibreOffice's
    SinglePageSheets is not the answer: it prints hidden sheets too.
    """
    styles = document.StyleFamilies.getByName("PageStyles")
    # Sheets can share a page style, so one wide sheet turns all of its sheets.
    wide = {}
    for sheet in document.Sheets:
        if not sheet.IsVisible:
            continue
        cursor = sheet.createCursor()
        cursor.gotoEndOfUsedArea(False)
        columns = cursor.RangeAddress.EndColumn + 1
        wide[sheet.PageStyle] = wide.get(sheet.PageStyle, False) or columns > PORTRAIT_COLUMNS
    for name, landscape in wide.items():
        style = styles.getByName(name)
        short, long = sorted((style.Width, style.Height))
        style.IsLandscape = landscape
        style.Width, style.Height = (long, short) if landscape else (short, long)
        style.ScaleToPagesX, style.ScaleToPagesY = 1, 0


def pdf_filter(document):
    if document.supportsService("com.sun.star.sheet.SpreadsheetDocument"):
        return "calc_pdf_Export"
    if document.supportsService("com.sun.star.presentation.PresentationDocument"):
        return "impress_pdf_Export"
    if document.supportsService("com.sun.star.text.TextDocument"):
        return "writer_pdf_Export"
    return None


def opened_as(document):
    """The name of the import filter LibreOffice picked."""
    return next((arg.Value for arg in document.getArgs() if arg.Name == "FilterName"), None)


def main(source, target, work):
    if os.path.getsize(source) == 0:
        refuse("unreadable")
    desktop = start_office(work)
    try:
        document = desktop.loadComponentFromURL(
            "file://" + source,
            "_blank",
            0,
            (
                prop("Hidden", True),
                prop("ReadOnly", True),
                prop("MacroExecutionMode", 0),  # never
                prop("UpdateDocMode", 0),  # never fetch what it links to
            ),
        )
    except DisposedException:
        # LibreOffice died, which is no verdict on the file.
        raise
    except Exception:
        document = None
    # A file with a password comes back empty too: nobody is here to type it.
    if document is None:
        refuse("unreadable")
    export = pdf_filter(document)
    if export is None or opened_as(document) in AS_PLAIN_TEXT:
        refuse("unreadable")
    if export == "calc_pdf_Export":
        fit_sheets(document)
    if document.getRendererCount(document, ()) > MAX_PAGES:
        refuse("too_long")
    document.storeToURL("file://" + target, (prop("FilterName", export),))
    os._exit(0)


if __name__ == "__main__":
    main(*sys.argv[1:4])
