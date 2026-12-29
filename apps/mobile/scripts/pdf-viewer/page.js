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
 * the first page shows long before a large file has all arrived.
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
    for (var at = 0; at < binary.length; at++) bytes[at] = binary.charCodeAt(at);
    return bytes;
  }

  function blobUrl(source, type) {
    return URL.createObjectURL(new Blob([source], { type: type }));
  }

  var pdfjsPromise = null;

  /** pdf.js, imported from a Blob URL, with its worker from another. */
  function loadPdfJs() {
    if (!pdfjsPromise) {
      pdfjsPromise = import(blobUrl(SOURCES.pdf, "text/javascript")).then(
        function (pdfjs) {
          pdfjs.GlobalWorkerOptions.workerPort = new Worker(
            blobUrl(SOURCES.worker, "text/javascript"),
            { type: "module" },
          );
          return pdfjs;
        },
      );
    }
    return pdfjsPromise;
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

  /** Pieces still arriving, by where in the file each begins. */
  var arriving = {};
  /** Takes the pieces pdf.js asked for, once the file is opening. */
  var asked = null;
  var started = false;
  /** Once the file has opened, a stray error no longer means it can't be drawn. */
  var opened = false;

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
      if (started) {
        if (asked) asked.onDataRange(begin, bytes);
        return;
      }
      started = true;
      open(bytes, total).catch(function (error) {
        fail((error && error.name) || error);
      });
    },
  };

  /** Opens the file from its first piece, which may be all of it. */
  function open(bytes, total) {
    if (bytes.length >= total) return openWhole(bytes, 1);
    return loadPdfJs().then(function (pdfjs) {
      asked = new pdfjs.PDFDataRangeTransport(total, bytes, true);
      asked.requestDataRange = function (begin, end) {
        post({ type: "range", begin: begin, end: end });
      };
      return read(pdfjs, {
        range: asked,
        rangeChunkSize: PIECE_BYTES,
        disableStream: true,
      }).then(function (doc) {
        return layOut(pdfjs, doc, 1).then(function (view) {
          // Once all of it is here, each page takes its own size.
          doc
            .getDownloadInfo()
            .then(function () {
              return ownSizes(doc, view.pages);
            })
            .then(function (broken) {
              if (!broken) return undefined;
              // pdf.js mends a broken list of pages only as it opens a file
              // from all of its bytes (`workerForPieces`).
              return doc.getData().then(function (all) {
                var at = inView(view.pages).number;
                view.end();
                return openWhole(all, at);
              });
            })
            .catch(function (error) {
              fail((error && error.name) || error);
            });
        });
      });
    });
  }

  /** Opens a file that is all here, at page `at`. */
  function openWhole(bytes, at) {
    return loadPdfJs().then(function (pdfjs) {
      return read(pdfjs, { data: bytes }).then(function (doc) {
        return layOut(pdfjs, doc, at).then(function (view) {
          ownSizes(doc, view.pages);
        });
      });
    });
  }

  function read(pdfjs, source) {
    var task = pdfjs.getDocument(
      Object.assign(source, {
        enableXfa: false,
        useWorkerFetch: false,
        BinaryDataFactory: InlineDataFactory,
      }),
    );
    // A file behind a password can't be opened here: say so, don't ask.
    task.onPassword = function () {
      fail("PasswordException");
      task.destroy();
    };
    return task.promise;
  }

  function sizeOf(pdfPage) {
    var viewport = pdfPage.getViewport({ scale: 1 });
    return { width: viewport.width, height: viewport.height };
  }

  /**
   * Every page's place, at the first page's size until its own is known:
   * reading them all first would wait on pieces from all over the file.
   * Shows page `at`.
   */
  function layOut(pdfjs, doc, at) {
    return doc.getPage(1).then(function (first) {
      var size = sizeOf(first);
      var column = document.getElementById("pages");
      var pages = [];
      for (var n = 1; n <= doc.numPages; n++) {
        var box = document.createElement("div");
        box.className = "page";
        box.style.aspectRatio = size.width + " / " + size.height;
        box.setAttribute("data-page", String(n));
        column.appendChild(box);
        pages.push({ box: box, size: size, number: n, canvas: null, task: null });
      }
      opened = true;
      var start = pages[Math.min(at, pages.length) - 1];
      if (at > 1) start.box.scrollIntoView();
      return firstDrawn(draw(pdfjs, doc, pages, start)).then(function () {
        post({ type: "pages", pages: pages.length });
        return { pages: pages, end: watch(pdfjs, doc, pages) };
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

  /** The page across the middle of the screen, or the last above it. */
  function inView(pages) {
    var middle = window.innerHeight / 2;
    for (var i = 0; i < pages.length; i++) {
      if (pages[i].box.getBoundingClientRect().bottom >= middle) return pages[i];
    }
    return pages[pages.length - 1];
  }

  /**
   * Gives pages their own sizes, by place in `sizes`, and keeps the page being
   * read where it is on screen.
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
    var reading = inView(pages).box;
    var before = reading.getBoundingClientRect().top;
    wrong.forEach(function (page) {
      page.size = sizes[page.number - 1];
      page.box.style.aspectRatio = page.size.width + " / " + page.size.height;
    });
    var moved = reading.getBoundingClientRect().top - before;
    if (moved) window.scrollBy(0, moved);
  }

  /** Draws a page; what it returns settles once it is drawn, or can't be. */
  function draw(pdfjs, doc, pages, page) {
    if (page.canvas) return Promise.resolve();
    var canvas = document.createElement("canvas");
    page.canvas = canvas;
    page.box.appendChild(canvas);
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
        var task = pdfPage.render({
          canvas: canvas,
          viewport: viewport,
          annotationMode: pdfjs.AnnotationMode.ENABLE,
        });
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
          });
      })
      .catch(function () {
        return undefined;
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
  }

  /** Draws pages as they near the view; what it returns takes them all away. */
  function watch(pdfjs, doc, pages) {
    var byBox = new Map();
    pages.forEach(function (page) {
      byBox.set(page.box, page);
    });
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          var page = byBox.get(entry.target);
          if (!page) return;
          if (entry.isIntersecting) draw(pdfjs, doc, pages, page);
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
