import { useEffect } from "react";
import {
  failedUploadsNotice,
  type FailedUploadsNotice,
} from "@repo/chat-core/failed-uploads-notice";
import {
  removeStagedPhotos,
  retryStagedPhoto,
  stagedPhotoScopes,
  stagedPhotosIn,
  subscribeStagedPhotos,
} from "@/lib/chat/staged-photos";
import { dismissToast, errorToast } from "../ui/toast";

/**
 * Says that a chat photo didn't upload, once, in an error toast (#8544):
 * whichever screen the member is on, since a photo keeps going up after they
 * leave its conversation (#8182), as web's `staged-files.ts` does.
 *
 * One that can be tried again keeps its retry mark in its box, and Try again
 * works from anywhere; closed, the toast isn't said again on the way back.
 * One that was refused leaves its box, with why, since it would be refused
 * the same way.
 *
 * Held once by the shell, so a conversation's composer doesn't say it too.
 */
export function usePhotoNotices(): void {
  useEffect(() => {
    const notices = new Map<string, FailedUploadsNotice>();
    const noticeOf = (scope: string): FailedUploadsNotice => {
      let notice = notices.get(scope);
      if (!notice) {
        notice = failedUploadsNotice(
          {
            show: (line, retryAll) =>
              errorToast({
                line,
                track: "composer: photos failed",
                retry: retryAll,
              }),
            dismiss: dismissToast,
          },
          (key) => retryStagedPhoto(scope, key),
        );
        notices.set(scope, notice);
      }
      return notice;
    };
    const closeAll = () => {
      for (const notice of notices.values()) notice.close();
      notices.clear();
    };
    const hear = (scope: string | null) => {
      // Everything was dropped: a Try again would reach nothing.
      if (scope === null) return closeAll();
      const failed = stagedPhotosIn(scope).filter(
        ({ status }) => status === "failed",
      );
      const refused = failed.filter(({ retryable }) => !retryable);
      if (refused.length > 0) {
        // Off the row first, which is heard here again without them.
        removeStagedPhotos(
          scope,
          refused.map(({ key }) => key),
        );
        for (const { reason } of refused) {
          noticeOf(scope).refused({ photo: true, why: reason ?? "" });
        }
        return;
      }
      if (failed.length > 0 || notices.has(scope)) {
        noticeOf(scope).update(failed.map(({ key }) => ({ key, photo: true })));
      }
    };
    const stop = subscribeStagedPhotos(hear);
    // Any that failed while nothing listened.
    for (const scope of stagedPhotoScopes()) hear(scope);
    return () => {
      stop();
      closeAll();
    };
  }, []);
}
