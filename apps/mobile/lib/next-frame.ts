/** The next frame, or the next turn where there are no frames (tests). */
export function nextFrame(run: () => void): void {
  if (typeof requestAnimationFrame === "undefined") setTimeout(run, 0);
  else requestAnimationFrame(() => run());
}
