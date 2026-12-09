"use client";

import { ChevronLeft, ChevronRight, Copy, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BOX_CORNERS,
  useBoxEditor,
  type BoxEditorProps,
} from "@/lib/backwork-bulk/use-box-editor";

/**
 * The redaction editor for backwork bulk upload (#3499), ported from the old
 * chapter app's `PdfRedactor` and fixed: pointer events (mouse, pen, touch),
 * select, move, resize from any corner, delete, undo, and keyboard page
 * navigation.
 *
 * It shows rendered page images and draws boxes over them in page units
 * (`geometry.ts`), so nothing here burns anything in. The flattener does that
 * when the document finishes in the background (`flattenPdf`). Page images
 * come from `loadPreview`, which the queue's prepare step has already run for
 * page 1.
 */
export type PdfRedactorProps = BoxEditorProps;

/** Its behaviour is `useBoxEditor`, which the new look's editor draws too (#7305). */
export function PdfRedactor(props: PdfRedactorProps) {
  const { pageCount } = props;
  const {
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
    handlers,
    onBoxDown,
    onHandleDown,
  } = useBoxEditor(props);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => goTo(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[4.5rem] text-center text-caption font-semibold tabular-nums text-foreground">
            Page {page} of {pageCount}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next page"
            disabled={page >= pageCount}
            onClick={() => goTo(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Button type="button" variant="ghost" size="toolbar" onClick={undo} className="gap-1.5">
            <Undo2 className="h-4 w-4" /> Undo
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="toolbar"
            disabled={selected === null}
            onClick={deleteSelected}
            className="gap-1.5"
          >
            <Trash2 className="h-4 w-4" /> Delete box
          </Button>
          {pageCount > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="toolbar"
              disabled={pageBoxes.length === 0}
              onClick={copyToAllPages}
              className="gap-1.5"
            >
              <Copy className="h-4 w-4" /> Copy boxes to every page
            </Button>
          ) : null}
        </div>
      </div>

      <div className="relative mx-auto w-full max-w-[860px] overflow-hidden rounded-lg border border-border bg-white">
        {previewError ? (
          <p className="p-6 text-caption text-destructive-text">{previewError}</p>
        ) : preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimizable asset */}
            <img
              src={preview.url}
              alt={`Page ${page}`}
              draggable={false}
              className="block h-auto w-full select-none"
            />
            <div
              ref={overlay}
              data-testid="redaction-overlay"
              aria-label="Drag to cover a name or ID. Select a box to move, resize, or delete it."
              className="absolute inset-0 cursor-crosshair touch-none"
              {...handlers}
            >
              {pageBoxes.map((box, index) => (
                <div
                  key={index}
                  data-testid="redaction-box"
                  className={cn(
                    "absolute cursor-move bg-black",
                    selected === index
                      ? "border-2 border-accent-border"
                      : "border border-white/25",
                  )}
                  style={{
                    left: pct(box.x, preview.width),
                    top: pct(box.y, preview.height),
                    width: pct(box.width, preview.width),
                    height: pct(box.height, preview.height),
                  }}
                  onPointerDown={(event) => onBoxDown(event, index)}
                >
                  {selected === index
                    ? BOX_CORNERS.map((corner) => (
                        <span
                          key={corner}
                          aria-hidden
                          onPointerDown={(event) => onHandleDown(event, index, corner)}
                          className={cn(
                            "absolute h-3 w-3 rounded-full border border-black bg-white pointer-coarse:h-5 pointer-coarse:w-5",
                            corner === "nw" && "-left-1.5 -top-1.5 cursor-nwse-resize",
                            corner === "ne" && "-right-1.5 -top-1.5 cursor-nesw-resize",
                            corner === "sw" && "-bottom-1.5 -left-1.5 cursor-nesw-resize",
                            corner === "se" && "-bottom-1.5 -right-1.5 cursor-nwse-resize",
                          )}
                        />
                      ))
                    : null}
                </div>
              ))}
              {drawing ? (
                <div
                  className="absolute border border-white/40 bg-black/80"
                  style={{
                    left: pct(drawing.x, preview.width),
                    top: pct(drawing.y, preview.height),
                    width: pct(drawing.width, preview.width),
                    height: pct(drawing.height, preview.height),
                  }}
                />
              ) : null}
            </div>
          </>
        ) : (
          <div className="aspect-[8.5/11] w-full animate-pulse bg-surface-1" />
        )}
      </div>
      <p className="text-caption text-muted-foreground" aria-live="polite">
        {total === 0
          ? "No boxes yet. Drag over a name, student ID, or anything else to hide."
          : `${total} ${total === 1 ? "box" : "boxes"} in this document, ${pageBoxes.length} on this page.`}
      </p>
    </div>
  );
}
