/**
 * The phone's PDF viewer page (3C8, #7300), run inside the WebView. It is
 * not part of the app's bundle as code: `build-pdf-viewer.cjs` inlines it
 * into one HTML string with pdf.js, its worker and two image decoders.
 *
 * The page has no network, no inputs, no links and no navigation (its CSP
 * forbids every fetch). The app hands it the file's bytes as base64 through
 * `window.frappPdf.chunk` and `window.frappPdf.end`; pdf.js parses them and
 * paints canvases. The member's file is never loaded as a page
 * (`spec/behavior/chapter-docs.md` section Two links).
 *
 * The bytes come in pieces, each named by where in the file it begins (#9236).
 * The first opens the file, and pdf.js asks for the rest as it needs it, so
 * the first page shows long before a large file has all arrived. A damaged
 * file, which pdf.js can mend only with every byte in hand, is asked for
 * whole and opened again.
 *
 * It tells the app, through `ReactNativeWebView.postMessage`, one JSON
 * message at a time (`lib/pdf-viewer/messages.ts` reads them):
 * `{type: "ready"}` once it can take bytes, `{type: "range", begin, end}` for
 * a piece it needs, `{type: "pages", pages}` once the first page is drawn,
 * `{type: "page", page}` as the reader scrolls, and `{type: "error", reason}`
 * when it can't draw the file.
 */
(function () {
  "use strict";

  var SOURCES = window.__FRAPP_PDF_SOURCES__;
  delete window.__FRAPP_PDF_SOURCES__;

  /** Safari's canvas limit (4096 x 4096), as web's `MAX_CANVAS_PIXELS`. */
  var MAX_CANVAS_PIXELS = 4096 * 4096;
  /** Pages drawn ahead of the view, and kept behind it, in screen heights. */
  var DRAW_MARGIN = "150% 0px";
  /** What pdf.js asks for at a time. Each ask is a round trip on the phone's connection. */
  var PIECE_BYTES = 256 * 1024;
  /** How long a page that is on show can go without being given a frame. */
  var FRAME_WITHIN_MS = 500;
  /** How long since it last scrolled before the view counts as still. */
  var STILL_MS = 150;
  /**
   * The most pages laid out. How many there are is only what the file says,
   * and a place made for each of a few million would hang the phone.
   */
  var MAX_PAGES = 10000;

  function post(message) {
    var bridge = window.ReactNativeWebView;
    if (bridge) bridge.postMessage(JSON.stringify(message));
  }

  function fail(reason) {
    post({ type: "error", reason: String(reason || "unknown").slice(0, 200) });
  }

  function base64ToBytes(base64) {
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var at = 0; at < binary.length; at++)
      bytes[at] = binary.charCodeAt(at);
    return bytes;
  }

  function blobUrl(source, type) {
    return URL.createObjectURL(new Blob([source], { type: type }));
  }

  var loading = null;

  /**
   * pdf.js, imported from a Blob URL, and its worker, from another. Every
   * opening is handed this one worker, so closing one file leaves it running.
   */
  function loadPdfJs() {
    if (!loading) {
      loading = import(blobUrl(SOURCES.pdf, "text/javascript")).then(
        function (pdfjs) {
          var port = new Worker(blobUrl(SOURCES.worker, "text/javascript"), {
            type: "module",
          });
          return {
            pdfjs: pdfjs,
            worker: pdfjs.PDFWorker.create({ port: port }),
          };
        },
      );
    }
    return loading;
  }

  /**
   * Hands pdf.js its image decoders from the page itself, so a JPEG 2000 or
   * JBIG2 scan (most copier output) draws rather than going blank. Fonts and
   * character maps a file doesn't embed aren't carried: pdf.js falls back to
   * the system's fonts for those.
   */
  function InlineDataFactory() {}
  InlineDataFactory.prototype.fetch = function (request) {
    var wasm = request.kind === "wasmUrl" && SOURCES.wasm[request.filename];
    if (wasm) return Promise.resolve(base64ToBytes(wasm));
    return Promise.reject(new Error("Not carried: " + request.filename));
  };

  /** The parts of the pieces still arriving, by where each piece begins. */
  var arriving = {};
  /** What takes a piece once it is all here: the first one opens the file. */
  var arrived = open;
  /** Once pages are laid out, a stray error no longer means they can't be. */
  var opened = false;
  /** Every byte is here, so a page that can't be read now never will be. */
  var allHere = false;

  window.frappPdf = {
    /** Some of the piece that begins at `begin`. */
    chunk: function (begin, part) {
      (arriving[begin] = arriving[begin] || []).push(part);
    },
    /** That piece is all here, of a file of `total` bytes. */
    end: function (begin, total) {
      var bytes;
      try {
        bytes = base64ToBytes((arriving[begin] || []).join(""));
      } catch (error) {
        fail("bytes: " + (error && error.message));
        return;
      }
      delete arriving[begin];
      arrived(begin, bytes, total);
    },
  };

  /** Opens the file from its first piece, which may be all of it. */
  function open(begin, bytes, total) {
    arrived = function () {};
    var opening =
      bytes.length >= total ? openWhole(bytes) : openInPieces(bytes, total);
    opening.catch(function (error) {
      fail((error && error.name) || error);
    });
  }

  /** Opens a file of `total` bytes from its `first`, asking for the rest as pdf.js does. */
  function openInPieces(first, total) {
    return loadPdfJs()
      .then(function (pdf) {
        return read(pdf, {
          range: pieces(pdf.pdfjs, first, total),
          rangeChunkSize: PIECE_BYTES,
          disableStream: true,
        });
      })
      .then(function (doc) {
        return layOut(doc).then(
          function (view) {
            void settle(doc, view);
          },
          function (error) {
            return doc.loadingTask.destroy().then(function () {
              throw error;
            });
          },
        );
      })
      .catch(function (error) {
        if (opened || (error && error.name === "PasswordException"))
          throw error;
        return allOf(total).then(function (bytes) {
          return openWhole(bytes);
        });
      });
  }

  /** Where pdf.js asks for the pieces it needs, and is given each. */
  function pieces(pdfjs, first, total) {
    var range = new pdfjs.PDFDataRangeTransport(total, first, true);
    /** What it is waiting for: each piece's end, by its beginning. */
    var asks = new Map();
    var whole = null;
    range.requestDataRange = function (begin, end) {
      if (whole) {
        range.onDataRange(begin, whole.slice(begin, end));
        return;
      }
      asks.set(begin, end);
      post({ type: "range", begin: begin, end: end });
    };
    arrived = function (from, bytes) {
      // A server may answer for a piece with the whole file. pdf.js takes only
      // the piece it asked for.
      if (bytes.length >= total) whole = bytes;
      asks.forEach(function (end, begin) {
        if (begin < from || end > from + bytes.length) return;
        asks.delete(begin);
        range.onDataRange(begin, bytes.subarray(begin - from, end - from));
      });
    };
    return range;
  }

  /** All of the file, asked for in one piece. */
  function allOf(total) {
    return new Promise(function (resolve) {
      arrived = function (begin, bytes) {
        if (bytes.length >= total) resolve(bytes);
      };
      post({ type: "range", begin: 0, end: total });
    });
  }

  /**
   * Opens a file that is all here, at its first page, or in the place of
   * `before`, the same file's view until now.
   */
  function openWhole(bytes, before) {
    allHere = true;
    return loadPdfJs()
      .then(function (pdf) {
        return read(pdf, { data: bytes });
      })
      .then(function (doc) {
        return layOut(doc, before).then(function (view) {
          void ownSizes(doc, view.pages);
        });
      });
  }

  /**
   * Once all of a file opened in pieces is here: each page takes its own
   * size, and a file whose list of pages turns out to be broken is opened
   * again, because pdf.js mends that only as it opens a file from all of its
   * bytes (`workerForPieces`).
   */
  function settle(doc, view) {
    return doc
      .getDownloadInfo()
      .then(function () {
        return ownSizes(doc, view.pages);
      })
      .then(function (broken) {
        if (!broken) return undefined;
        return doc
          .getData()
          .then(function (bytes) {
            return openWhole(bytes, view);
          })
          .then(function () {
            return doc.loadingTask.destroy();
          });
      })
      .catch(function () {
        // What is laid out stays to be read, and nothing more is coming.
        allHere = true;
        view.pages.forEach(function (page) {
          page.box.classList.remove("waiting");
        });
      });
  }

  /** Opens a file with pdf.js, or rejects with nothing of it left behind. */
  function read(pdf, source) {
    var task = pdf.pdfjs.getDocument(
      Object.assign(source, {
        worker: pdf.worker,
        enableXfa: false,
        useWorkerFetch: false,
        BinaryDataFactory: InlineDataFactory,
      }),
    );
    return new Promise(function (resolve, reject) {
      function refuse(error) {
        function over() {
          reject(error);
        }
        task.destroy().then(over, over);
      }
      // A file behind a password can't be opened here: say so, don't ask.
      task.onPassword = function () {
        refuse({ name: "PasswordException" });
      };
      task.promise.then(resolve, refuse);
    });
  }

  function sizeOf(pdfPage) {
    var viewport = pdfPage.getViewport({ scale: 1 });
    return { width: viewport.width, height: viewport.height };
  }

  /**
   * Every page's place, at the first page's size until its own is known:
   * reading them all first would wait on pieces from all over the file.
   * Opens at the first page, or where the reader was in `before`, which it
   * takes the place of.
   */
  function layOut(doc, before) {
    if (doc.numPages > MAX_PAGES)
      return Promise.reject({ name: "TooManyPages" });
    return doc.getPage(1).then(function (first) {
      var size = sizeOf(first);
      var place = before && placeIn(before.pages, []);
      if (before) before.close();
      var column = document.getElementById("pages");
      var pages = [];
      for (var n = 1; n <= doc.numPages; n++) {
        var box = document.createElement("div");
        box.className = "page";
        box.style.aspectRatio = size.width + " / " + size.height;
        box.setAttribute("data-page", String(n));
        column.appendChild(box);
        pages.push({
          box: box,
          size: size,
          number: n,
          canvas: null,
          task: null,
        });
      }
      opened = true;
      var start = pages[0];
      if (place) {
        goTo(pages, place);
        start = inView(pages);
      }
      return firstDrawn(draw(doc, pages, start)).then(function () {
        post({ type: "pages", pages: pages.length });
        return { pages: pages, close: watch(doc, pages) };
      });
    });
  }

  /**
   * The app covers this page until it hears "pages", and pdf.js draws in
   * frames, which a covered page may not be given: then don't wait for it.
   */
  function firstDrawn(drawn) {
    return new Promise(function (resolve) {
      var framed = false;
      requestAnimationFrame(function () {
        framed = true;
      });
      setTimeout(function () {
        if (!framed) resolve();
      }, FRAME_WITHIN_MS);
      drawn.then(resolve);
    });
  }

  /**
   * Each page takes its own size, all of the file being here. Says whether
   * any page couldn't be read.
   */
  function ownSizes(doc, pages) {
    var broken = false;
    return Promise.all(
      pages.map(function (page) {
        return doc.getPage(page.number).then(
          function (pdfPage) {
            var size = sizeOf(pdfPage);
            if (!page.canvas) pdfPage.cleanup();
            return size;
          },
          function () {
            broken = true;
            return page.size;
          },
        );
      }),
    ).then(function (sizes) {
      resize(pages, sizes);
      return broken;
    });
  }

  /**
   * The page being read: the one under `readingLine`, or the last above it.
   * Web counts the same way (`pageInView` in
   * `apps/web/frapp/resources/file-zoom.ts`).
   */
  function inView(pages) {
    var line = readingLine();
    for (var i = pages.length - 1; i > 0; i--) {
      if (pages[i].box.getBoundingClientRect().top <= line) return pages[i];
    }
    return pages[0];
  }

  /**
   * A line a third of the way down the screen. It starts at the top and ends
   * at the foot, so the first page and the last are both counted where several
   * fit at once, as slides do.
   */
  function readingLine() {
    var height = window.innerHeight;
    var most = document.documentElement.scrollHeight - height;
    var ramp = Math.min(most, height) / 3;
    if (ramp <= 0) return 0;
    var down = Math.min(1, Math.max(0, window.scrollY) / ramp);
    var toFoot =
      1 - Math.min(1, Math.max(0, most - window.scrollY) / (2 * ramp));
    return (height / 3) * (down + 2 * toFoot);
  }

  /**
   * What is at the top of the screen, to be put back there once pages have
   * changed size: the first page on it that isn't `changing`, because that one
   * may be drawn and being read, or else the first of all.
   */
  function placeIn(pages, changing) {
    var place = null;
    for (var i = 0; i < pages.length; i++) {
      var box = pages[i].box.getBoundingClientRect();
      if (box.bottom <= 0) continue;
      if (place && box.top >= window.innerHeight) break;
      var held = changing.indexOf(pages[i]) < 0;
      if (held || !place) {
        place = { number: pages[i].number, top: box.top, height: box.height };
      }
      if (held) break;
    }
    return place || { number: pages.length, top: 0, height: 1 };
  }

  /** Puts that place back: a page cut off by the top of the screen, by as much of it. */
  function goTo(pages, place) {
    var page = pages[Math.min(place.number, pages.length) - 1];
    var box = page.box.getBoundingClientRect();
    var top =
      place.top < 0 ? (place.top / place.height) * box.height : place.top;
    if (Math.abs(box.top - top) >= 1) window.scrollBy(0, box.top - top);
  }

  var scrolledAt = 0;

  /**
   * Gives pages their own sizes, by place in `sizes`, and keeps what is being
   * read where it is on screen. That takes a scroll of its own when a page
   * above changes, which would stop the reader's flick short, so those wait
   * until the view is still.
   */
  function resize(pages, sizes) {
    var wrong = pages.filter(function (page, at) {
      var size = sizes[at];
      return (
        size &&
        (size.width !== page.size.width || size.height !== page.size.height)
      );
    });
    if (!wrong.length) return;
    var place = placeIn(pages, wrong);
    var still = Date.now() - scrolledAt >= STILL_MS;
    var waits = false;
    wrong.forEach(function (page) {
      if (!still && page.number <= place.number) {
        waits = true;
        return;
      }
      page.size = sizes[page.number - 1];
      page.box.style.aspectRatio = page.size.width + " / " + page.size.height;
    });
    if (still) goTo(pages, place);
    if (waits) {
      setTimeout(function () {
        resize(pages, sizes);
      }, STILL_MS);
    }
  }

  /** Draws a page; what it returns settles once it is drawn, or can't be. */
  function draw(doc, pages, page) {
    if (page.canvas) return Promise.resolve();
    var canvas = document.createElement("canvas");
    page.canvas = canvas;
    page.box.appendChild(canvas);
    // Its loading shape, until what it is made of has come.
    page.box.classList.add("waiting");
    return doc
      .getPage(page.number)
      .then(function (pdfPage) {
        if (page.canvas !== canvas) return undefined;
        var size = sizeOf(pdfPage);
        var sizes = [];
        sizes[page.number - 1] = size;
        resize(pages, sizes);
        var room = page.box.clientWidth || window.innerWidth;
        var ratio = Math.min(window.devicePixelRatio || 1, 3);
        var wanted = (room / size.width) * ratio;
        var most = Math.sqrt(MAX_CANVAS_PIXELS / (size.width * size.height));
        var viewport = pdfPage.getViewport({ scale: Math.min(wanted, most) });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        var task = pdfPage.render({ canvas: canvas, viewport: viewport });
        page.task = task;
        return task.promise
          .catch(function () {
            return undefined;
          })
          .then(function () {
            // A newer drawing of this page may have started since: leave its
            // task for `release` to cancel.
            if (page.task === task) page.task = null;
            // pdf.js keeps a drawn page's decoded images until told to let go.
            pdfPage.cleanup();
            return true;
          });
      })
      .catch(function () {
        // It may be read once all of the file is here (`settle`).
        return allHere;
      })
      .then(function (over) {
        if (over && page.canvas === canvas)
          page.box.classList.remove("waiting");
      });
  }

  /** A page far from the view gives its canvas memory back, as web's `releaseCanvas`. */
  function release(page) {
    if (page.task) page.task.cancel();
    page.task = null;
    if (!page.canvas) return;
    page.canvas.width = 0;
    page.canvas.height = 0;
    page.canvas.remove();
    page.canvas = null;
    page.box.classList.remove("waiting");
  }

  /** Draws pages as they near the view; what it returns takes them all away. */
  function watch(doc, pages) {
    var byBox = new Map();
    pages.forEach(function (page) {
      byBox.set(page.box, page);
    });
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var page = byBox.get(entry.target);
          if (!page) return;
          if (entry.isIntersecting) draw(doc, pages, page);
          else release(page);
        });
      },
      { rootMargin: DRAW_MARGIN },
    );
    pages.forEach(function (page) {
      observer.observe(page.box);
    });

    var shown = 0;
    var queued = false;
    function report() {
      queued = false;
      var at = inView(pages).number;
      if (at !== shown) {
        shown = at;
        post({ type: "page", page: at });
      }
    }
    function onScroll() {
      scrolledAt = Date.now();
      if (queued) return;
      queued = true;
      requestAnimationFrame(report);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    report();

    return function () {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
      pages.forEach(function (page) {
        release(page);
        page.box.remove();
      });
    };
  }

  window.addEventListener("error", function (event) {
    if (!opened) fail(event && event.message);
  });
  window.addEventListener("unhandledrejection", function (event) {
    if (!opened) fail(event && event.reason && event.reason.message);
  });

  // Before the bytes are here, so opening the file never waits on it too.
  loadPdfJs().catch(function () {
    return undefined;
  });
  post({ type: "ready" });
})();
