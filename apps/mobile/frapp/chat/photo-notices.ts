import { useEffect } from "react";
import { failedUploadsNotice } from "@repo/chat-core/failed-uploads-notice";
import {
  allStagedPhotos,
  removeStagedPhotos,
  retryStagedPhoto,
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
 * Held once by the shell, over every conversation together: only one toast
 * shows at a time, so one for each would put the last one's in place of the
 * others.
 */
export function usePhotoNotices(): void {
  useEffect(() => {
    const notice = failedUploadsNotice(
      {
        show: (line, retryAll) =>
          errorToast({
            line,
            track: "composer: photos failed",
            retry: retryAll,
          }),
        dismiss: dismissToast,
      },
      retryStagedPhoto,
    );
    const hear = (scope?: string | null) => {
      const failed = allStagedPhotos().filter(
        ({ status }) => status === "failed",
      );
      const refused = failed.filter(({ retryable }) => !retryable);
      if (refused.length > 0) {
        // Off the row first, which is heard here again without them.
        removeStagedPhotos(refused.map(({ key }) => key));
        for (const { reason } of refused) {
          notice.refused({ photo: true, why: reason ?? "" });
        }
        return;
      }
      notice.update(failed.map(({ key }) => ({ key, photo: true })));
      // Everything was dropped: what it said was the last member's.
      if (scope === null) notice.close();
    };
    const stop = subscribeStagedPhotos(hear);
    // Any that failed while nothing listened.
    hear();
    return () => {
      stop();
      notice.close();
    };
  }, []);
}
