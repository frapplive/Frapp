/**
 * The file viewer's zoom (3C7, #7299; boards R4File, R4FileWide): "Fit",
 * which fits the file to the pane's width and follows it as the pane
 * resizes, or a percentage the member stepped to.
 *
 * A percentage is of the file's own size, as every PDF reader counts it: a
 * PDF page at 100% is drawn at 96 CSS px to the inch (4/3 px a point), and a
 * photo at its own pixels.
 */
export type Zoom = "fit" | number;

/** The percentages − and + step through, as Chrome's and Drive's readers do. */
const ZOOM_STEPS = [
  25, 33, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400,
] as const;

const SMALLEST = ZOOM_STEPS[0];
const LARGEST = ZOOM_STEPS[ZOOM_STEPS.length - 1]!;

/** CSS px a PDF point takes at 100%: 96 px to the inch over 72 points. */
export const PDF_PX_PER_POINT = 96 / 72;

/**
 * How many times its 100% size the file is drawn. `fit` is that multiple
 * at fit to width, which the viewer measures.
 */
export function zoomFactor(zoom: Zoom, fit: number): number {
  return zoom === "fit" ? fit : zoom / 100;
}

/** The zoom as the control says it: "Fit", or "125%". */
export function zoomWord(zoom: Zoom, fitWord: string): string {
  return zoom === "fit" ? fitWord : `${Math.round(zoom)}%`;
}

/**
 * The next step in from where the file is drawn now (`1`), or out (`-1`).
 * From Fit, it steps from the percentage Fit happens to be, so + always
 * makes the file larger and − smaller. At the ends it stays.
 */
export function stepZoom(zoom: Zoom, fit: number, direction: 1 | -1): number {
  const now = zoomFactor(zoom, fit) * 100;
  if (direction === 1) {
    return ZOOM_STEPS.find((step) => step > now + 0.5) ?? LARGEST;
  }
  return [...ZOOM_STEPS].reverse().find((step) => step < now - 0.5) ?? SMALLEST;
}

/** Whether a step that way would change anything. */
export function canStep(zoom: Zoom, fit: number, direction: 1 | -1): boolean {
  const now = zoomFactor(zoom, fit) * 100;
  return direction === 1 ? now < LARGEST - 0.5 : now > SMALLEST + 0.5;
}

/**
 * The page being read: the one under a line a third of the way down the view.
 * The line starts at the top and ends at the foot, so the first page and the
 * last are both counted where several fit at once, as slides do. The phone's
 * viewer page counts the same way (`readingLine` in
 * `apps/mobile/scripts/pdf-viewer/page.js`). `tops` are each page's offset
 * from the top of the column, in order.
 */
export function pageInView(
  tops: readonly number[],
  scrollTop: number,
  viewHeight: number,
  columnHeight: number,
): number {
  const line =
    scrollTop + readingLine(scrollTop, viewHeight, columnHeight - viewHeight);
  let page = 1;
  tops.forEach((top, at) => {
    if (top <= line) page = at + 1;
  });
  return page;
}

/** How far down the view that line is, with `most` the furthest it scrolls. */
function readingLine(scrolled: number, height: number, most: number): number {
  const ramp = Math.min(most, height) / 3;
  if (ramp <= 0) return 0;
  const down = Math.min(1, Math.max(0, scrolled) / ramp);
  const toFoot = 1 - Math.min(1, Math.max(0, most - scrolled) / (2 * ramp));
  return (height / 3) * (down + 2 * toFoot);
}
