"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  MIN_BOX_SIZE,
  boxFromCorners,
  clampBox,
  countBoxes,
  type Box,
  type BoxesByPage,
} from "./geometry";
import type { PagePreview } from "./pdf";

/**
 * The redaction editor's behaviour (#3499), for backwork bulk upload and its
 * Check pages: the page in view and its rendered image, the boxes drawn over
 * it in page units (`geometry.ts`), and pointer events (mouse, pen, touch)
 * to draw, select, move and resize a box from any corner, with delete,
 * undo, copy to every page and keyboard page navigation. Nothing here burns
 * anything in: the flattener does that when the document finishes
 * (`flattenPdf`).
 *
 * Today's `PdfRedactor` and the new look's (3C13, #7305) both draw it, so
 * the two trees redact one way.
 */
export type BoxEditorProps = {
  pageCount: number;
  loadPreview: (page: number) => Promise<PagePreview>;
  boxes: BoxesByPage;
  onChange: (boxes: BoxesByPage) => void;
};

type Drag =
  | { kind: "draw"; start: { x: number; y: number }; current: { x: number; y: number } }
  | { kind: "move"; index: number; offset: { x: number; y: number } }
  | { kind: "resize"; index: number; anchor: { x: number; y: number } };

export const BOX_CORNERS = ["nw", "ne", "sw", "se"] as const;
export type BoxCorner = (typeof BOX_CORNERS)[number];

export function useBoxEditor({
  pageCount,
  loadPreview,
  boxes,
  onChange,
}: BoxEditorProps) {
  const [page, setPage] = useState(1);
  // What the last render of a page produced, tagged with its page, so another
  // page's image (and its size, which the boxes are measured against) is never
  // shown under this page's boxes while this one loads.
  const [shown, setShown] = useState<{
    page: number;
    preview?: PagePreview;
    error?: string;
  } | null>(null);
  const preview = shown?.page === page ? (shown.preview ?? null) : null;
  const previewError = shown?.page === page ? (shown.error ?? null) : null;
  const [selected, setSelected] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const history = useRef<BoxesByPage[]>([]);
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    loadPreview(page).then(
      (next) => live && setShown({ page, preview: next }),
      () => live && setShown({ page, error: "This page couldn't be shown." }),
    );
    return () => {
      live = false;
    };
  }, [page, loadPreview]);

  const pageBoxes = useMemo(() => boxes[page] ?? [], [boxes, page]);

  const commit = useCallback(
    (next: BoxesByPage) => {
      history.current.push(boxes);
      if (history.current.length > 100) history.current.shift();
      onChange(next);
    },
    [boxes, onChange],
  );

  const setPageBoxes = useCallback(
    (list: Box[], record = true) => {
      const next = { ...boxes, [page]: list };
      if (record) commit(next);
      else onChange(next);
    },
    [boxes, page, commit, onChange],
  );

  const undo = useCallback(() => {
    const previous = history.current.pop();
    if (previous) {
      setSelected(null);
      onChange(previous);
    }
  }, [onChange]);

  const deleteSelected = useCallback(() => {
    if (selected === null) return;
    setPageBoxes(pageBoxes.filter((_, i) => i !== selected));
    setSelected(null);
  }, [selected, pageBoxes, setPageBoxes]);

  const goTo = useCallback(
    (next: number) => {
      setSelected(null);
      setPage(Math.min(Math.max(next, 1), pageCount));
    },
    [pageCount],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("input, textarea, select, [role='combobox'], [role='listbox']")
      ) {
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undo();
      } else if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selected !== null
      ) {
        event.preventDefault();
        deleteSelected();
      } else if (event.key === "PageDown" || event.key === "ArrowRight") {
        goTo(page + 1);
      } else if (event.key === "PageUp" || event.key === "ArrowLeft") {
        goTo(page - 1);
      } else if (event.key === "Escape") {
        setSelected(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, deleteSelected, goTo, page, selected]);

  /** Pointer position in page units. */
  function toPage(event: PointerEvent): { x: number; y: number } {
    const rect = overlay.current!.getBoundingClientRect();
    const width = preview?.width ?? 1;
    const height = preview?.height ?? 1;
    return {
      x: ((event.clientX - rect.left) / rect.width) * width,
      y: ((event.clientY - rect.top) / rect.height) * height,
    };
  }

  function onBackgroundDown(event: PointerEvent) {
    if (!preview || event.button !== 0) return;
    overlay.current?.setPointerCapture(event.pointerId);
    const point = toPage(event);
    setSelected(null);
    setDrag({ kind: "draw", start: point, current: point });
  }

  function onBoxDown(event: PointerEvent, index: number) {
    event.stopPropagation();
    if (!preview || event.button !== 0) return;
    overlay.current?.setPointerCapture(event.pointerId);
    const point = toPage(event);
    const box = pageBoxes[index]!;
    setSelected(index);
    setDrag({ kind: "move", index, offset: { x: point.x - box.x, y: point.y - box.y } });
    history.current.push(boxes);
  }

  function onHandleDown(event: PointerEvent, index: number, corner: BoxCorner) {
    event.stopPropagation();
    if (!preview || event.button !== 0) return;
    overlay.current?.setPointerCapture(event.pointerId);
    const box = pageBoxes[index]!;
    const anchor = {
      x: corner.endsWith("w") ? box.x + box.width : box.x,
      y: corner.startsWith("n") ? box.y + box.height : box.y,
    };
    setSelected(index);
    setDrag({ kind: "resize", index, anchor });
    history.current.push(boxes);
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag || !preview) return;
    const point = toPage(event);
    if (drag.kind === "draw") {
      setDrag({ ...drag, current: point });
      return;
    }
    const list = [...pageBoxes];
    const box = list[drag.index]!;
    if (drag.kind === "move") {
      list[drag.index] = {
        ...box,
        x: Math.min(Math.max(point.x - drag.offset.x, 0), preview.width - box.width),
        y: Math.min(Math.max(point.y - drag.offset.y, 0), preview.height - box.height),
      };
    } else {
      list[drag.index] = clampBox(
        boxFromCorners(drag.anchor, point),
        preview.width,
        preview.height,
      );
    }
    setPageBoxes(list, false);
  }

  function onPointerUp() {
    if (!drag || !preview) return;
    if (drag.kind === "draw") {
      const box = clampBox(
        boxFromCorners(drag.start, drag.current),
        preview.width,
        preview.height,
      );
      if (box.width >= MIN_BOX_SIZE && box.height >= MIN_BOX_SIZE) {
        setPageBoxes([...pageBoxes, box]);
        setSelected(pageBoxes.length);
      }
    } else {
      // A move or resize that ends below the minimum is dropped.
      const box = pageBoxes[drag.index];
      if (box && (box.width < MIN_BOX_SIZE || box.height < MIN_BOX_SIZE)) {
        setPageBoxes(pageBoxes.filter((_, i) => i !== drag.index), false);
        setSelected(null);
      }
    }
    setDrag(null);
  }

  // Adds this page's boxes to every page, keeping what each page already
  // has: a box drawn on another page is a redaction too, and never dropped.
  function copyToAllPages() {
    const same = (a: Box, b: Box) =>
      a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
    const next: BoxesByPage = {};
    for (let p = 1; p <= pageCount; p += 1) {
      const own = boxes[p] ?? [];
      next[p] = [...own, ...pageBoxes.filter((box) => !own.some((o) => same(o, box)))];
    }
    commit(next);
  }

  const drawing =
    drag?.kind === "draw" && preview
      ? clampBox(boxFromCorners(drag.start, drag.current), preview.width, preview.height)
      : null;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const total = countBoxes(boxes);

  return {
    page,
    goTo,
    preview,
    previewError,
    pageBoxes,
    selected,
    overlay,
    undo,
    deleteSelected,
    copyToAllPages,
    drawing,
    total,
    pct,
    handlers: {
      onPointerDown: onBackgroundDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
    },
    onBoxDown,
    onHandleDown,
  };
}
