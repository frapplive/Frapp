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
 * It tells the app, through `ReactNativeWebView.postMessage`, one JSON
 * message at a time (`lib/pdf-viewer/messages.ts` reads them):
 * `{type: "ready"}` once it can take bytes, `{type: "pages", pages}` once the
 * file opened, `{type: "page", page}` as the reader scrolls, and
 * `{type: "error", reason}` when it can't draw the file.
 */
(function () {
  "use strict";

  var SOURCES = window.__FRAPP_PDF_SOURCES__;
  delete window.__FRAPP_PDF_SOURCES__;

  /** Safari's canvas limit (4096 x 4096), as web's `MAX_CANVAS_PIXELS`. */
  var MAX_CANVAS_PIXELS = 4096 * 4096;
  /** Pages drawn ahead of the view, and kept behind it, in screen heights. */
  var DRAW_MARGIN = "150% 0px";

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

  var parts = [];
  var started = false;
  /** Once the file has opened, a stray error no longer means it can't be drawn. */
  var opened = false;

  window.frappPdf = {
    chunk: function (part) {
      parts.push(part);
    },
    end: function () {
      if (started) return;
      started = true;
      var bytes;
      try {
        bytes = base64ToBytes(parts.join(""));
      } catch (error) {
        fail("bytes: " + (error && error.message));
        return;
      }
      parts = [];
      open(bytes).catch(function (error) {
        fail((error && error.name) || error);
      });
    },
  };

  function open(bytes) {
    return loadPdfJs().then(function (pdfjs) {
      var task = pdfjs.getDocument({
        data: bytes,
        enableXfa: false,
        useWorkerFetch: false,
        BinaryDataFactory: InlineDataFactory,
      });
      // A file behind a password can't be opened here: say so, don't ask.
      task.onPassword = function () {
        fail("PasswordException");
        task.destroy();
      };
      return task.promise.then(function (doc) {
        return layOut(pdfjs, doc);
      });
    });
  }

  function layOut(pdfjs, doc) {
    var numbers = [];
    for (var n = 1; n <= doc.numPages; n++) numbers.push(n);
    return Promise.all(
      numbers.map(function (number) {
        return doc.getPage(number).then(function (page) {
          var viewport = page.getViewport({ scale: 1 });
          page.cleanup();
          return { width: viewport.width, height: viewport.height };
        });
      }),
    ).then(function (sizes) {
      var column = document.getElementById("pages");
      var pages = sizes.map(function (size, at) {
        var box = document.createElement("div");
        box.className = "page";
        box.style.aspectRatio = size.width + " / " + size.height;
        box.setAttribute("data-page", String(at + 1));
        column.appendChild(box);
        return { box: box, size: size, number: at + 1, canvas: null, task: null };
      });
      opened = true;
      post({ type: "pages", pages: pages.length });
      watch(pdfjs, doc, pages);
    });
  }

  function draw(pdfjs, doc, page) {
    if (page.canvas) return;
    var canvas = document.createElement("canvas");
    page.canvas = canvas;
    page.box.appendChild(canvas);
    var room = page.box.clientWidth || window.innerWidth;
    var ratio = Math.min(window.devicePixelRatio || 1, 3);
    var wanted = (room / page.size.width) * ratio;
    var most = Math.sqrt(MAX_CANVAS_PIXELS / (page.size.width * page.size.height));
    var scale = Math.min(wanted, most);
    doc.getPage(page.number).then(function (pdfPage) {
      if (page.canvas !== canvas) return;
      var viewport = pdfPage.getViewport({ scale: scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      var task = pdfPage.render({
        canvas: canvas,
        viewport: viewport,
        annotationMode: pdfjs.AnnotationMode.ENABLE,
      });
      page.task = task;
      task.promise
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
          if (entry.isIntersecting) draw(pdfjs, doc, page);
          else release(page);
        });
      },
      { rootMargin: DRAW_MARGIN },
    );
    pages.forEach(function (page) {
      observer.observe(page.box);
    });

    // The page in view is the one across the middle of the screen.
    var shown = 0;
    var queued = false;
    function report() {
      queued = false;
      var middle = window.innerHeight / 2;
      var at = shown || 1;
      for (var i = 0; i < pages.length; i++) {
        var rect = pages[i].box.getBoundingClientRect();
        if (rect.bottom >= middle) {
          at = pages[i].number;
          break;
        }
        at = pages[i].number;
      }
      if (at !== shown) {
        shown = at;
        post({ type: "page", page: at });
      }
    }
    window.addEventListener(
      "scroll",
      function () {
        if (queued) return;
        queued = true;
        requestAnimationFrame(report);
      },
      { passive: true },
    );
    report();
  }

  window.addEventListener("error", function (event) {
    if (!opened) fail(event && event.message);
  });
  window.addEventListener("unhandledrejection", function (event) {
    if (!opened) fail(event && event.reason && event.reason.message);
  });

  post({ type: "ready" });
})();
