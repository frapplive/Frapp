import { webLook } from "../look/web";
import type { PhotoViewerLook } from "./photo-viewer.look";

const uiClass = webLook<PhotoViewerLook>("photo-viewer");

/** In the place of a photo or a video that can't be shown. */
export function ViewerFailed({ children }: { children: string }) {
  return (
    <p role="status" data-viewer-hold className={uiClass("failed")}>
      {children}
    </p>
  );
}
