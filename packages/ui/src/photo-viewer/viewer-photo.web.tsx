import { PHOTO_LOAD_FAILED } from "@repo/validation";
import { type MouseEvent, type Ref, useRef, useState } from "react";
import type { ZoomState } from "../zoom-photo/zoom-photo.model";
import { ViewerFailed } from "./viewer-failed.web";

const PHOTO_CLASS =
  "fr:block fr:max-h-full fr:max-w-full fr:rounded-tile fr:object-contain fr:transition-transform fr:duration-micro fr:ease-out fr:motion-reduce:transition-none";

/**
 * The photo shown, or that it couldn't load. Drawn anew for each one stepped
 * to and each opening, so one that failed is tried again then. The first time
 * its link fails it asks `refresh` for a fresh one, which comes back as its
 * `src`; with none, or the same one, it says it couldn't load.
 */
export function ShownPhoto({
  ref,
  src,
  label,
  zoom,
  resting,
  refresh,
  onClick,
}: {
  ref: Ref<HTMLImageElement>;
  src: string;
  label: string;
  zoom: ZoomState;
  /** The controls have faded, and the pointer with them. */
  resting: boolean;
  refresh?: () => Promise<string | null>;
  onClick: (event: MouseEvent<HTMLImageElement>) => void;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const asked = useRef(false);
  function retry() {
    if (!refresh || asked.current) {
      setFailed(src);
      return;
    }
    asked.current = true;
    void refresh()
      .then((fresh) => {
        if (!fresh || fresh === src) setFailed(src);
      })
      .catch(() => setFailed(src));
  }
  if (failed === src) return <ViewerFailed>{PHOTO_LOAD_FAILED}</ViewerFailed>;
  const pointerClass = resting
    ? "fr:cursor-none"
    : zoom.scale > 1
      ? "fr:cursor-zoom-out"
      : "fr:cursor-zoom-in";
  return (
    <img
      ref={ref}
      src={src}
      alt={label}
      draggable={false}
      onClick={onClick}
      onLoad={() => {
        asked.current = false;
      }}
      onError={retry}
      style={{
        transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
      }}
      className={`${PHOTO_CLASS} ${pointerClass}`}
    />
  );
}
