"use client";

import { HoldContent } from "@repo/ui/web/hold-content";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type Ref,
} from "react";
import { RESOURCES_WORDS } from "@repo/hooks";
import {
  recordOpening,
  type FileFrom,
  type OpeningRecord,
} from "@repo/hooks/file-opened";
import { space, timing } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { useLeftAt } from "../ui/use-kept-scroll";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import {
  destroyPdf,
  drawPdfPage,
  openPdf,
  releaseCanvas,
  type OpenPdf,
  type PdfDocument,
  type PdfDrawing,
  type PdfPageSize,
} from "../ui/pdf";
import { FileDidntArrive } from "../ui/pdf-pieces";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  PDF_PX_PER_POINT,
  canStep,
  pageInView,
  stepZoom,
  zoomFactor,
  zoomWord,
  type Zoom,
} from "./file-zoom";

/**
 * The room either side of the file at Fit: the column's `fr:px-8`, which
 * Fit takes off the pane's width.
 */
const FIT_GUTTER = space[8] * 2;

/** How far a pinch or a Control-wheel moves before the zoom takes a step. */
const WHEEL_PER_STEP = 50;

/**
 * The zoom and the room for it, shared by a PDF and a photo: the pane's
 * width (for Fit), the zoom, the keys (Control or Command with + or −, and
 * 0 for Fit) and Control with the wheel, which is also a trackpad's pinch.
 * Stepping keeps the part of the file being read in view.
 */
function useFileZoom(
  /** CSS px across the file at 100%: the widest page, or the photo. */
  baseWidth: number | null,
  /**
   * Fit never draws the file larger than 100%: a small photo, and a page with
   * the whole window, where filling it would leave a few lines on screen.
   */
  fitCap: boolean,
  /** The zoom it opens at. */
  start: Zoom = "fit",
) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [zoom, setZoom] = useState(start);
  const anchor = useRef<{ top: number; left: number } | null>(null);
  const room = width === null ? null : Math.max(width - FIT_GUTTER, 0);
  const fitted =
    baseWidth && room !== null && baseWidth > 0 ? room / baseWidth : 1;
  const fit = fitCap ? Math.min(fitted, 1) : fitted;
  const factor = zoomFactor(zoom, fit);

  const zoomTo = useCallback(
    (next: Zoom) => {
      const node = ref.current;
      // Only a zoom that changes the size keeps the place: one that doesn't
      // (Fit at Fit, + at 400%) draws nothing, and an anchor left behind
      // would jump the view at the next resize.
      const moves = Math.abs(zoomFactor(next, fit) - factor) > 0.001;
      if (moves && node && node.scrollHeight > 0) {
        anchor.current = {
          top: (node.scrollTop + node.clientHeight / 2) / node.scrollHeight,
          left: (node.scrollLeft + node.clientWidth / 2) / node.scrollWidth,
        };
      }
      setZoom(next);
    },
    [ref, fit, factor],
  );

  // After a step, the middle of the view is where it was in the file.
  useLayoutEffect(() => {
    const node = ref.current;
    const at = anchor.current;
    if (!node || !at) return;
    anchor.current = null;
    node.scrollTop = at.top * node.scrollHeight - node.clientHeight / 2;
    node.scrollLeft = at.left * node.scrollWidth - node.clientWidth / 2;
  }, [factor, ref]);

  const step = useCallback(
    (direction: 1 | -1) => zoomTo(stepZoom(zoom, fit, direction)),
    [zoom, fit, zoomTo],
  );

  // Control or Command with + or − zooms the file, not the whole page; 0
  // goes back to Fit. Heard on the way down, because a `Viewer` stops its
  // keys at its edge.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (event.key === "=" || event.key === "+") step(1);
      else if (event.key === "-") step(-1);
      else if (event.key === "0") zoomTo("fit");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [step, zoomTo]);

  // Control with the wheel, and a trackpad's pinch, which browsers send as
  // one. React's wheel listener is passive, so it can't keep the browser
  // from zooming the page: this one is the element's own.
  const wheel = useRef(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      wheel.current += event.deltaY;
      if (Math.abs(wheel.current) < WHEEL_PER_STEP) return;
      step(wheel.current < 0 ? 1 : -1);
      wheel.current = 0;
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [ref, step]);

  return { ref, room, zoom, fit, factor, zoomTo, step };
}

/**
 * The floating control over the file (R4File): page, zoom, fit.
 * A solid floating layer, not glass: it sits over the file itself, mostly a
 * white page, where glass's thin fill left its words without contrast
 * (glass is for chrome over the wash, `packages/ui/src/glass`).
 */
function FileControls({
  page,
  zoom,
  fit,
  onZoom,
  onStep,
}: {
  /** "Page 1 of 2", for a PDF. */
  page?: string;
  zoom: Zoom;
  fit: number;
  onZoom: (zoom: Zoom) => void;
  onStep: (direction: 1 | -1) => void;
}) {
  const word = zoomWord(zoom, RESOURCES_WORDS.fit);
  return (
    <div
      role="toolbar"
      aria-label={RESOURCES_WORDS.fileControls}
      className="fr:absolute fr:bottom-4 fr:left-1/2 fr:z-float fr:flex fr:h-control-large fr:-translate-x-1/2 fr:items-center fr:gap-1 fr:rounded-full fr:border fr:border-lift-on-page-edge fr:bg-lift-on-page fr:px-2 fr:shadow-lift-on-page"
    >
      {page ? (
        <>
          <span
            aria-live="polite"
            className="fr:px-2 fr:text-label fr:whitespace-nowrap fr:text-text fr:tabular-nums"
          >
            {page}
          </span>
          <ControlRule />
        </>
      ) : null}
      <IconButton
        symbol="minus"
        label={RESOURCES_WORDS.zoomOut}
        size="small"
        aria-disabled={!canStep(zoom, fit, -1)}
        onClick={() => {
          if (canStep(zoom, fit, -1)) onStep(-1);
        }}
      />
      <button
        type="button"
        aria-label={
          zoom === "fit"
            ? RESOURCES_WORDS.fit
            : `${word}, ${RESOURCES_WORDS.backToFit}`
        }
        onClick={() => onZoom("fit")}
        className={cn(
          "fr:h-control-small fr:min-w-control fr:cursor-pointer fr:rounded-button fr:border-0 fr:bg-transparent fr:px-2 fr:text-label fr:text-text fr:tabular-nums fr:hover:bg-fill-hover fr:active:bg-fill-active",
          FOCUS_CLASS,
        )}
      >
        {word}
      </button>
      <IconButton
        symbol="plus"
        label={RESOURCES_WORDS.zoomIn}
        size="small"
        aria-disabled={!canStep(zoom, fit, 1)}
        onClick={() => {
          if (canStep(zoom, fit, 1)) onStep(1);
        }}
      />
      <ControlRule />
      <IconButton
        symbol="wide"
        label={RESOURCES_WORDS.fitWidth}
        size="small"
        aria-pressed={zoom === "fit"}
        onClick={() => onZoom("fit")}
      />
    </div>
  );
}

/** The hairline between the control's groups. */
function ControlRule() {
  return (
    <span aria-hidden="true" className="fr:mx-1 fr:h-4 fr:w-px fr:bg-line" />
  );
}

/**
 * The room the file is drawn in: it scrolls both ways, the file centred
 * while it is narrower than the pane, and the control floats over its foot.
 */
function FileStage({
  scrollRef,
  onScroll,
  controls,
  children,
}: {
  scrollRef: Ref<HTMLDivElement>;
  onScroll?: () => void;
  controls: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        tabIndex={0}
        className={cn("fr:min-h-0 fr:flex-1 fr:overflow-auto", FOCUS_CLASS)}
      >
        <div className="fr:mx-auto fr:flex fr:w-max fr:min-w-full fr:flex-col fr:items-center fr:gap-4 fr:px-8 fr:pt-4 fr:pb-16">
          {children}
        </div>
      </div>
      {controls}
    </div>
  );
}

/** A letter page's width at its own size, in CSS px. */
const LETTER_WIDTH = 612 * PDF_PX_PER_POINT;

/** A page-shaped placeholder while the file loads: the shape the first page takes. */
export function FileSkeleton({
  type,
  fillsWindow = false,
}: {
  /** What is coming, by its extension: slides are wide. */
  type?: string;
  /** Over the whole window, where a page stops at its own size (`PdfFile`). */
  fillsWindow?: boolean;
}) {
  return (
    <div className="fr:flex fr:flex-1 fr:items-start fr:justify-center fr:overflow-hidden fr:px-8 fr:pt-4">
      {/* The file isn't there yet (#7604). */}
      <HoldContent />
      <div
        role="status"
        aria-label={RESOURCES_WORDS.loadingFile}
        style={fillsWindow ? { maxWidth: LETTER_WIDTH } : undefined}
        className={cn(
          "fr:w-full fr:rounded-tile fr:bg-raised",
          type === "pptx" || type === "ppt"
            ? "fr:aspect-16/9"
            : "fr:aspect-17/22",
        )}
      />
    </div>
  );
}

type PdfState =
  | { status: "loading" }
  /**
   * `arrived` false: the bytes never came (a dropped connection, or a link
   * past its hour), which a fresh link can fix. True: they did, and pdf.js
   * couldn't read them, which trying again won't.
   */
  | { status: "error"; error: unknown; arrived: boolean }
  | { status: "ready"; pdf: OpenPdf };

/**
 * A PDF, every page in one column (R4File). It is opened once with pdf.js and
 * kept in memory while the viewer is open: scrolling, zooming and a pane made
 * larger all draw from that, never fetching it again. A large one comes in
 * pieces, so its first page shows before the rest is here (`openPdf`). Each
 * page has its room from the start, and only the pages near the view are
 * drawn, at the zoom times the screen's density; a page that scrolls far away
 * gives its canvas back.
 *
 * The link is read once: a refetch that mints a new one doesn't reload a
 * file already open. When the load fails and a newer link has come since,
 * it tries that one (`onStale`).
 */
export function PdfFile({
  url,
  title,
  onStale,
  onRetry,
  freshUrl,
  from,
  type,
  since,
  fillsWindow,
}: {
  url: string;
  title: string;
  /** Left out where the link given never changes (`useHeldLink`). */
  onStale?: () => void;
  onRetry: () => void;
  /** A newly signed link, for when `url` stops working part way through. */
  freshUrl: () => Promise<string | null>;
  /** Where it was opened, for the record of how that went (`file-opened`). */
  from: FileFrom;
  /** What the member opened, by its extension, when this is an Office file's copy. */
  type?: string;
  /** When it was asked for, where its copy had to be waited for (`useLinkRecord`). */
  since?: () => number | undefined;
  /** It is in a `Viewer`, over the whole window: a message's PDF. */
  fillsWindow?: boolean;
}) {
  const [src] = useState(url);
  const [state, setState] = useState<PdfState>({ status: "loading" });
  const stale = state.status === "error" && url !== src;
  useEffect(() => {
    if (stale) onStale?.();
  }, [stale, onStale]);
  const latest = useRef({ freshUrl, from, type, since });
  useEffect(() => {
    latest.current = { freshUrl, from, type, since };
  }, [freshUrl, from, type, since]);
  const opening = useRef<{ record: OpeningRecord; showing: boolean } | null>(
    null,
  );

  useEffect(() => {
    const record = recordOpening({
      way: "viewer",
      from: latest.current.from,
      type: latest.current.type ?? "pdf",
      since: latest.current.since?.(),
    });
    const mine = { record, showing: false };
    opening.current = mine;
    let opened: PdfDocument | null = null;
    // Leaving the file while it downloads stops the download.
    const leaving = new AbortController();
    const { signal } = leaving;
    const fail = (error: unknown) => {
      if (signal.aborted) return;
      record.failed(error instanceof Error ? error.name : "unknown");
      setState({
        status: "error",
        error,
        arrived: !(error instanceof FileDidntArrive),
      });
    };
    (async () => {
      const { rest, ...pdf } = await openPdf(src, {
        signal,
        showing: () => mine.showing,
        freshUrl: () => latest.current.freshUrl(),
        sized: record.sized,
        stuck: () => record.failed("piece"),
        failed: fail,
      });
      // Torn down here when the viewer moved on while pdf.js parsed: the
      // cleanup below ran before there was anything to destroy.
      if (signal.aborted) {
        void destroyPdf(pdf.doc);
        return;
      }
      opened = pdf.doc;
      setState({ status: "ready", pdf });
      if (!rest) return;
      // What is laid out stays to be read when its rest can't be.
      const all = await rest().catch(() => null);
      if (!all) return;
      if (signal.aborted) {
        if (all.doc !== pdf.doc) void destroyPdf(all.doc);
        return;
      }
      opened = all.doc;
      setState((now) =>
        now.status === "ready" ? { status: "ready", pdf: all } : now,
      );
      if (all.doc !== pdf.doc) void destroyPdf(pdf.doc);
    })().catch(fail);
    return () => {
      record.left();
      leaving.abort();
      if (opened) void destroyPdf(opened);
    };
  }, [src]);

  const onShown = useCallback(() => {
    if (!opening.current) return;
    opening.current.showing = true;
    opening.current.record.shown();
  }, []);
  const onBlank = useCallback(() => {
    if (!opening.current?.showing) opening.current?.record.failed("page");
  }, []);

  const onPageSize = useCallback((page: number, size: PdfPageSize) => {
    setState((now) => {
      if (now.status !== "ready") return now;
      const { doc, sizes } = now.pdf;
      const had = sizes[page - 1];
      if (had?.width === size.width && had.height === size.height) return now;
      return {
        status: "ready",
        pdf: {
          doc,
          sizes: sizes.map((old, at) => (at === page - 1 ? size : old)),
        },
      };
    });
  }, []);

  if (state.status === "error") {
    return (
      <div
        className="fr:mx-auto fr:w-full fr:px-pane-pad fr:pt-4"
        style={fillsWindow ? { maxWidth: LETTER_WIDTH } : undefined}
      >
        {state.arrived ? (
          <ErrorCard title={RESOURCES_WORDS.cantShowFile} error={state.error} />
        ) : (
          <ErrorCard
            title={RESOURCES_WORDS.cantShowFile}
            body={RESOURCES_WORDS.fileDidntArrive}
            onRetry={onRetry}
          />
        )}
      </div>
    );
  }
  if (state.status === "loading") {
    return <FileSkeleton type={type} fillsWindow={fillsWindow} />;
  }
  return (
    <PdfPages
      pdf={state.pdf}
      title={title}
      fillsWindow={fillsWindow}
      onShown={onShown}
      onBlank={onBlank}
      onPageSize={onPageSize}
    />
  );
}

/** Where the pages were, and how far down them the reader was. */
type Layout = {
  scrolled: number;
  height: number;
  /** All the pages, one under another, with the room around them. */
  column: number;
  pages: { top: number; height: number }[];
  sizes: readonly PdfPageSize[];
  /** What the pages are drawn at, and how wide at most: Fit follows the pane. */
  scale: number;
  most: number;
  zoom: Zoom;
};

/**
 * Puts what is being read back where it was, when pages take their own sizes
 * or Fit follows a pane that changed width. A step of the zoom keeps its own
 * place (`useFileZoom`). Returns what reads where the pages are, for every
 * scroll.
 */
function useKeptPlace(
  viewRef: RefObject<HTMLDivElement | null>,
  elementsRef: RefObject<(HTMLDivElement | null)[]>,
  sizes: readonly PdfPageSize[],
  scale: number,
  most: number,
  zoom: Zoom,
): () => Layout | null {
  const last = useRef<Layout | null>(null);
  const look = useCallback(() => {
    const node = viewRef.current;
    if (!node) return null;
    // A mended file can have fewer pages than it first said.
    const pages = elementsRef.current.slice(0, sizes.length).map((page) => ({
      top: page?.offsetTop ?? 0,
      height: page?.offsetHeight ?? 0,
    }));
    const now = {
      scrolled: node.scrollTop,
      height: node.clientHeight,
      column: node.scrollHeight,
      pages,
      sizes,
      scale,
      most,
      zoom,
    };
    last.current = now;
    return now;
  }, [viewRef, elementsRef, sizes, scale, most, zoom]);
  useLayoutEffect(() => {
    const was = last.current;
    const now = look();
    if (!was || !now || was.scrolled <= 0 || was.zoom !== zoom) return;
    const place = heldPage(was, now);
    if (!place) return;
    viewRef.current?.scrollTo({ top: place });
    look();
  }, [look, viewRef, zoom]);
  return look;
}

/**
 * How far down the view goes to leave what is being read where it is. It is
 * held to the first page on screen that stays as it was, which may be the one
 * being read, and to the first of all when every one changes. A page cut off
 * by the top of the view is put back cut off by as much of it.
 */
function heldPage(was: Layout, now: Layout): number | null {
  const same = (at: number) =>
    was.scale === now.scale &&
    was.most === now.most &&
    was.sizes[at]?.width === now.sizes[at]?.width &&
    was.sizes[at]?.height === now.sizes[at]?.height;
  const seen = was.pages.flatMap(({ top, height }, at) =>
    top + height > was.scrolled && top < was.scrolled + was.height ? [at] : [],
  );
  const at = seen.find(same) ?? seen[0];
  const before = at === undefined ? undefined : was.pages[at];
  const after = at === undefined ? undefined : now.pages[at];
  if (!before || !after) return null;
  const above = was.scrolled - before.top;
  return (
    after.top + (above > 0 ? (above / before.height) * after.height : above)
  );
}

/** What a PDF was left at: the page at the top of the view, and how far down it. */
type LeftAt = { page: number; down: number; across: number };

/** The page `layout` has at the top of its view. */
function topPage({ pages, scrolled }: Layout): Omit<LeftAt, "across"> {
  const below = pages.findIndex(({ top, height }) => top + height > scrolled);
  const at = below < 0 ? pages.length - 1 : below;
  const { top, height } = pages[at]!;
  return { page: at + 1, down: height > 0 ? (scrolled - top) / height : 0 };
}

/**
 * The pages of an open PDF, with the control that zooms them. A file's own
 * page is gone back to where it was left, at the zoom it was left at.
 */
export function PdfPages({
  pdf,
  title,
  fillsWindow = false,
  startAt,
  over,
  onShown,
  onBlank,
  onPageSize,
}: {
  pdf: OpenPdf;
  title: string;
  fillsWindow?: boolean;
  /** The page it opens at. */
  startAt?: number | null;
  /** What is laid over a page, filling its room. */
  over?: (page: number, size: PdfPageSize) => ReactNode;
  /** A page is drawn, so there is something to read. */
  onShown?: () => void;
  /** The first page can't be drawn. */
  onBlank?: () => void;
  /** A page's own size, which it may have been given its room before. */
  onPageSize?: (page: number, size: PdfPageSize) => void;
}) {
  const { sizes } = pdf;
  // The widest page there was on opening. One that turns out wider, once more
  // of the file is here, is drawn to this width, or to the pane's where that is
  // more, because fitting it at its own would shrink every page under the
  // reader.
  const [widest] = useState(() => Math.max(...sizes.map((size) => size.width)));
  // One over the window, or opened at a page, starts where it was asked to.
  const returns = !fillsWindow && startAt === undefined;
  const [left, keepPlace] = useLeftAt<LeftAt>(returns ? "pdf" : null);
  const [leftZoom, keepZoom] = useLeftAt<Zoom>(returns ? "pdf-zoom" : null);
  const view = useFileZoom(widest * PDF_PX_PER_POINT, fillsWindow, leftZoom);
  const onZoomed = useEffectEvent(keepZoom);
  useEffect(() => onZoomed(view.zoom), [view.zoom]);
  const scale = view.factor * PDF_PX_PER_POINT;
  const most = Math.max(widest * scale, view.room ?? 0);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const look = useKeptPlace(view.ref, pageRefs, sizes, scale, most, view.zoom);
  const [page, setPage] = useState(1);
  // The pages within a screen of the view are drawn; the rest wait as
  // their placeholders. Without an IntersectionObserver (jsdom), every page
  // counts as near.
  const [near, setNear] = useState<ReadonlySet<number>>(() =>
    typeof IntersectionObserver === "undefined"
      ? new Set(sizes.map((_, at) => at + 1))
      : new Set([1, 2]),
  );
  // The first page is drawn alone, so nothing else asks for its share of the
  // connection before it is there to read.
  const [begun, setBegun] = useState(false);
  const onDrawn = useCallback(
    (number: number, drawn: boolean) => {
      if (drawn) onShown?.();
      else if (number === 1) onBlank?.();
      if (number === 1) setBegun(true);
    },
    [onShown, onBlank],
  );

  // The arrows and Page Down read on at once: a `Viewer` takes the focus on
  // opening, and hands it on here unless it has moved to a control since.
  useEffect(() => {
    const node = view.ref.current;
    if (!fillsWindow || !node) return;
    if (document.activeElement === node.closest('[role="dialog"]')) {
      node.focus({ preventScroll: true });
    }
  }, [fillsWindow, view.ref]);

  const measured = view.room !== null;
  const started = useRef(false);
  useLayoutEffect(() => {
    if (started.current || !measured) return;
    started.current = true;
    const from =
      left ??
      (startAt && startAt !== 1 ? { page: startAt, down: 0, across: 0 } : null);
    const page = from && pageRefs.current[from.page - 1];
    if (!page) return;
    view.ref.current?.scrollTo({
      top: page.offsetTop + from.down * page.offsetHeight,
      left: from.across,
    });
  }, [measured, startAt, left, view.ref]);

  const onScroll = () => {
    const now = look();
    if (!now) return;
    const tops = now.pages.map(({ top }) => top);
    setPage(pageInView(tops, now.scrolled, now.height, now.column));
    if (now.scrolled > 0) setBegun(true);
    // A hidden pane reads as at its top, which is not where it was left.
    if (now.height > 0) {
      const across = view.ref.current?.scrollLeft ?? 0;
      keepPlace({ ...topPage(now), across });
    }
  };

  useEffect(() => {
    const root = view.ref.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setNear((before) => {
          const next = new Set(before);
          for (const entry of entries) {
            const number = Number((entry.target as HTMLElement).dataset.page);
            if (entry.isIntersecting) next.add(number);
            else next.delete(number);
          }
          return next;
        });
      },
      { root, rootMargin: "100% 0px" },
    );
    for (const element of pageRefs.current) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [sizes.length, view.ref]);

  return (
    <FileStage
      scrollRef={view.ref}
      onScroll={onScroll}
      controls={
        <FileControls
          page={RESOURCES_WORDS.pageOf(
            Math.min(page, sizes.length),
            sizes.length,
          )}
          zoom={view.zoom}
          fit={view.fit}
          onZoom={view.zoomTo}
          onStep={view.step}
        />
      }
    >
      {/* The page isn't there yet (#7604). */}
      {begun ? null : <HoldContent />}
      {sizes.map((size, at) => (
        <PdfPage
          key={at}
          ref={(element) => {
            pageRefs.current[at] = element;
          }}
          doc={pdf.doc}
          number={at + 1}
          size={size}
          scale={Math.min(scale, most / size.width)}
          near={begun ? near.has(at + 1) : at === 0}
          onDrawn={onDrawn}
          onSize={onPageSize}
          label={RESOURCES_WORDS.pageAlt(title, at + 1, sizes.length)}
          over={over?.(at + 1, size)}
        />
      ))}
    </FileStage>
  );
}

/** The class each page's canvas is drawn with: it fills the page's room. */
const PAGE_CANVAS_CLASS = "fr:block fr:size-full";

/**
 * One page: its room, sized from its own page at the zoom, and, while it
 * is near the view, its drawing. A new zoom draws into a fresh canvas and
 * swaps it in when done, so the page never flashes blank; the old one is
 * released.
 */
function PdfPage({
  ref,
  doc,
  number,
  size,
  scale,
  near,
  onDrawn,
  onSize,
  label,
  over,
}: {
  ref: (element: HTMLDivElement | null) => void;
  doc: PdfDocument;
  number: number;
  size: PdfPageSize;
  /** CSS px a point. */
  scale: number;
  near: boolean;
  /** It is drawn, or can't be. */
  onDrawn: (page: number, drawn: boolean) => void;
  onSize?: (page: number, size: PdfPageSize) => void;
  label: string;
  over?: ReactNode;
}) {
  const holder = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const room = holder.current;
    if (!room) return;
    if (!near) {
      for (const old of room.querySelectorAll("canvas")) releaseCanvas(old);
      room.replaceChildren();
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.className = PAGE_CANVAS_CLASS;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    let drawing: PdfDrawing | null = null;
    let swapped = false;
    let left = false;
    const draw = () => {
      drawing = drawPdfPage(doc, number, canvas, scale * ratio, (own) => {
        if (!left) onSize?.(number, own);
      });
      drawing.done.then(
        () => {
          if (!left) onDrawn(number, true);
          if (!room.isConnected || canvas.width === 0) return;
          for (const old of room.querySelectorAll("canvas")) releaseCanvas(old);
          room.replaceChildren(canvas);
          swapped = true;
        },
        // A page that can't be drawn keeps its room (and any drawing it had,
        // stretched); the rest of the file still reads.
        () => {
          if (!left) onDrawn(number, false);
        },
      );
    };
    // A page already drawn is redrawn once the size has rested: its drawing
    // stretches to the new room meanwhile. A page drawn for the first time
    // draws at once.
    const wait = room.querySelector("canvas")
      ? window.setTimeout(draw, timing.pageRedrawRest)
      : (draw(), undefined);
    return () => {
      left = true;
      window.clearTimeout(wait);
      drawing?.cancel();
      if (!swapped) releaseCanvas(canvas);
    };
  }, [doc, number, scale, near, onDrawn, onSize]);

  return (
    <div ref={ref} data-page={number} className="fr:relative fr:shrink-0">
      <div
        ref={holder}
        role="img"
        aria-label={label}
        style={{ width: size.width * scale, height: size.height * scale }}
        className="fr:overflow-hidden fr:rounded-mark fr:bg-raised fr:shadow-float"
      />
      {over}
    </div>
  );
}

/**
 * A photo (an image the viewer draws: chat's raster list), with the same
 * zoom and no page count. A plain `<img>`, never the Next image loader,
 * which would strip the signed link's query string. An image whose bytes
 * don't decode, or whose link failed, says so.
 */
export function ImageFile({
  url,
  title,
  onStale,
  onRetry,
  from,
  type,
}: {
  url: string;
  title: string;
  onStale: () => void;
  onRetry: () => void;
  /** Where it was opened, for the record of how that went (`file-opened`). */
  from: FileFrom;
  /** Its extension. */
  type: string | undefined;
}) {
  const facts = useRef({ from, type });
  const record = useRef<OpeningRecord | null>(null);
  useEffect(() => {
    const opening = recordOpening({ way: "viewer", ...facts.current });
    record.current = opening;
    return () => opening.left();
  }, []);
  // The link is read once, as a PDF's is: a refetch on focus mints a new
  // one, and following it would reload the photo and lose its zoom. When it
  // fails and a newer link has come since, it tries that one.
  const [src] = useState(url);
  const [natural, setNatural] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const stale = failed && url !== src;
  useEffect(() => {
    if (stale) onStale();
  }, [stale, onStale]);
  const view = useFileZoom(natural?.width ?? null, true);
  if (failed) {
    return (
      <div className="fr:px-pane-pad fr:pt-4">
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          body={RESOURCES_WORDS.fileDidntArrive}
          onRetry={onRetry}
        />
      </div>
    );
  }
  return (
    <FileStage
      scrollRef={view.ref}
      controls={
        <FileControls
          zoom={view.zoom}
          fit={view.fit}
          onZoom={view.zoomTo}
          onStep={view.step}
        />
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={title}
        onLoad={(event) => {
          record.current?.shown();
          setNatural({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          });
        }}
        onError={() => {
          record.current?.failed("image");
          setFailed(true);
        }}
        style={
          natural
            ? {
                width: natural.width * view.factor,
                height: natural.height * view.factor,
              }
            : undefined
        }
        className="fr:block fr:max-w-none fr:shrink-0 fr:rounded-mark"
      />
    </FileStage>
  );
}
