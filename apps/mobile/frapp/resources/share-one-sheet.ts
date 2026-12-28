import { useRef } from "react";
import { failureLine } from "@repo/hooks/error-copy";
import { shareDocumentFile } from "@/lib/more/document-file";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Hands a file to the share sheet, saved or opened in an app the member
 * picks, never shown as a page (`chapter-docs.md` § Two links, #4409), for
 * Documents and Backwork alike. One share sheet at a time, and the latest
 * tap wins: iOS refuses a second sheet over the first (lesson 120), so a
 * file whose link arrives after a later tap is not presented, and says
 * nothing.
 *
 * `read` fetches the file's signed link (`GET /v1/documents/{id}`, or
 * `/v1/backwork/{id}`); `cantLine` is the screen's words for a file that
 * couldn't be had.
 */
export function useShareOneSheet(cantLine: string) {
  const sharing = useRef<string | null>(null);
  const share = (id: string, read: () => Promise<unknown>) => {
    sharing.current = id;
    read()
      .then((payload) =>
        shareDocumentFile(id, payload, () => sharing.current === id),
      )
      .then(
        (shared) => {
          if (!shared && sharing.current === id)
            errorToast({ line: cantLine, track: "share-one-sheet: cant line" });
        },
        (error: unknown) =>
          errorToast({
            line: failureLine(error, cantLine),
            track: "share-one-sheet: toast line",
          }),
      )
      .finally(() => {
        if (sharing.current === id) sharing.current = null;
      });
  };
  /** Drops a sheet still on its way, so it never lands over what opened next. */
  share.drop = () => {
    sharing.current = null;
  };
  return share;
}
