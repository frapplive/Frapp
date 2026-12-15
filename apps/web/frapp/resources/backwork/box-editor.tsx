"use client";

import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks";
import {
  BOX_CORNERS,
  useBoxEditor,
  type BoxEditorProps,
} from "@/lib/backwork-bulk/use-box-editor";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { IconButton } from "../../ui/icon-button";
import { S } from "../../ui/symbol";
import { useOwnUndoKey } from "../../ui/toast";

/** Where each corner's handle sits on a selected box, and its cursor. */
const CORNER_CLASSES = {
  nw: "fr:-top-1.5 fr:-left-1.5 fr:cursor-nwse-resize",
  ne: "fr:-top-1.5 fr:-right-1.5 fr:cursor-nesw-resize",
  sw: "fr:-bottom-1.5 fr:-left-1.5 fr:cursor-nesw-resize",
  se: "fr:-right-1.5 fr:-bottom-1.5 fr:cursor-nwse-resize",
} as const;

/**
 * Black out names on a page before it uploads (`spec/behavior/backwork.md`
 * § PDF Redaction), in the new look (3C13, #7305). Its behaviour is today's
 * (`useBoxEditor`): drag over the page to draw a box, select one to move it,
 * resize it from a corner or delete it, Undo, copy one page's boxes to every
 * page, and the arrows and Page Up and Down to turn pages. Ctrl+Z is its
 * own Undo while it shows, never a toast's from another screen.
 *
 * The page sits on the pane as the file viewer's do (3C7), with the page
 * control and the box tools in one quiet row above it; a box is drawn in the
 * black the flattener burns in (`redaction`), and the selected one carries
 * the focus colour's edge and its four handles.
 */
export function BoxEditor(props: BoxEditorProps) {
  const { pageCount } = props;
  useOwnUndoKey();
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
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1">
        <IconButton
          label={W.previousPage}
          size="small"
          disabled={page <= 1}
          onClick={() => goTo(page - 1)}
        >
          <S.back aria-hidden="true" />
        </IconButton>
        <span className="fr:text-center fr:text-label fr:tabular-nums">
          {W.pageOf(page, pageCount)}
        </span>
        <IconButton
          label={W.nextPage}
          size="small"
          disabled={page >= pageCount}
          onClick={() => goTo(page + 1)}
        >
          <S.open aria-hidden="true" />
        </IconButton>
        <div className="fr:ml-auto fr:flex fr:flex-wrap fr:items-center fr:gap-1">
          <Button size="small" variant="quiet" onClick={undo}>
            <S.undo aria-hidden="true" className="fr:size-icon-small" />
            {W.undo}
          </Button>
          <Button
            size="small"
            variant="quiet"
            disabled={selected === null}
            onClick={deleteSelected}
          >
            <S.delete aria-hidden="true" className="fr:size-icon-small" />
            {W.deleteBox}
          </Button>
          {pageCount > 1 ? (
            <Button
              size="small"
              variant="quiet"
              disabled={pageBoxes.length === 0}
              onClick={copyToAllPages}
            >
              <S.copy aria-hidden="true" className="fr:size-icon-small" />
              {W.copyBoxes}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="fr:relative fr:w-full fr:overflow-hidden fr:rounded-tile fr:bg-raised">
        {previewError ? (
          <p className="fr:m-0 fr:p-6 fr:text-label fr:text-bad">
            {W.pageFailed}
          </p>
        ) : preview ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, not an optimizable asset */}
            <img
              src={preview.url}
              alt={W.pageImage(page)}
              draggable={false}
              className="fr:block fr:h-auto fr:w-full fr:select-none"
            />
            <div
              ref={overlay}
              data-testid="redaction-overlay"
              aria-label={W.overlay}
              className="fr:absolute fr:inset-0 fr:cursor-crosshair fr:touch-none"
              {...handlers}
            >
              {pageBoxes.map((box, index) => (
                <div
                  key={index}
                  data-testid="redaction-box"
                  className={cn(
                    "fr:absolute fr:cursor-move fr:bg-redaction",
                    selected === index
                      ? "fr:outline-2 fr:outline-focus"
                      : "fr:outline-1 fr:outline-line-strong",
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
                          aria-hidden="true"
                          onPointerDown={(event) =>
                            onHandleDown(event, index, corner)
                          }
                          className={cn(
                            "fr:absolute fr:size-icon-small fr:rounded-full fr:border fr:border-redaction fr:bg-text fr:pointer-coarse:size-icon",
                            CORNER_CLASSES[corner],
                          )}
                        />
                      ))
                    : null}
                </div>
              ))}
              {drawing ? (
                <div
                  className="fr:absolute fr:bg-redaction fr:outline-1 fr:outline-line-strong"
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
          <div
            aria-label={W.loadingPdf}
            className="fr:aspect-17/22 fr:w-full fr:bg-fill-active"
          />
        )}
      </div>
      <p className="fr:m-0 fr:text-meta fr:text-text-muted" aria-live="polite">
        {W.boxCount(total, pageBoxes.length)}
      </p>
    </div>
  );
}
