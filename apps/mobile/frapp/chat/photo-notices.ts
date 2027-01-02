import { useEffect } from "react";
import { failedUploadsNotice } from "@repo/chat-core/failed-uploads-notice";
import { isSentScope } from "@repo/chat-core/sending-files";
import { sayFailedUploads } from "@repo/chat-core/staged-uploads";
import { stagedPhotos } from "@/lib/chat/staged-photos";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";

/**
 * Says that a chat photo didn't upload, once, in an error toast (#8544):
 * whichever screen the member is on, since a photo keeps going up after they
 * leave its conversation (#8182), as web's `staged-files.ts` does.
 *
 * What it says is `sayFailedUploads`, web's too. Try again works from
 * anywhere; closed, the toast isn't said again on the way back.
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
      stagedPhotos.retry,
    );
    const hear = (scope?: string | null) => {
      sayFailedUploads(
        stagedPhotos,
        // A sent message says so itself (`not-sent-notice.ts`).
        stagedPhotos.all((scope) => !isSentScope(scope)),
        () => ({ photo: true }),
        notice,
      );
      // Everything was dropped: what it said was the last member's.
      if (scope === null) notice.close();
    };
    const stop = stagedPhotos.subscribe(hear);
    // Any that failed while nothing listened.
    hear();
    return () => {
      stop();
      notice.close();
    };
  }, []);
}
