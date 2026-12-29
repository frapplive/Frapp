import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { failureLine } from "@repo/hooks/error-copy";
import { documentExtension, shareDocumentFile } from "@/lib/more/document-file";
import { errorToast } from "@repo/ui/phone/toast";
import {
  type FileFrom,
  type OpeningRecord,
  recordOpening,
} from "@repo/hooks/file-opened";

type ShareFile = (id: string, read: () => Promise<unknown>) => void;

/** A file on its way to the share sheet. */
interface OnItsWay {
  id: string;
  /** Whose it is: the `useShareOneSheet` that was asked for it. */
  by: ShareFile;
  download: AbortController;
  record: OpeningRecord;
  /** Its sheet is up, so there is nothing left to stop. */
  presented: boolean;
}

/** The one file on its way, whichever screen it was tapped on. */
let coming: OnItsWay | null = null;

/** Drops the file on its way, so its sheet never lands over what opened next. */
function dropComing(): void {
  const was = coming;
  coming = null;
  if (!was || was.presented) return;
  was.record.left();
  was.download.abort();
}

/**
 * Hands a file to the share sheet, saved or opened in an app the member
 * picks, never shown as a page (`chapter-docs.md` § Two links, #4409), for
 * Documents and Backwork alike. One share sheet at a time, and the latest
 * tap wins: iOS refuses a second sheet over the first (lesson 120), so a
 * file still on its way when another is tapped stops downloading, is not
 * presented, and says nothing. It would otherwise take the connection from
 * the one the member is waiting for (#9236). The same file tapped again is
 * already coming, so that tap changes nothing.
 *
 * `read` fetches the file's signed link (`GET /v1/documents/{id}`, or
 * `/v1/backwork/{id}`); `cantLine` is the screen's words for a file that
 * couldn't be had, and `from` where it was opened, for `file-opened`. Both
 * are the screen's own and never change.
 */
export function useShareOneSheet(cantLine: string, from: FileFrom): ShareFile {
  const [share] = useState(() => oneSheet(cantLine, from));
  // Nor does a sheet land over the screen the member left this one for,
  // whether this one is gone or still there under it.
  useFocusEffect(
    useCallback(
      () => () => {
        if (coming?.by === share) dropComing();
      },
      [share],
    ),
  );
  return share;
}

function oneSheet(cantLine: string, from: FileFrom): ShareFile {
  const start = async (id: string, read: () => Promise<unknown>) => {
    if (coming?.id === id && !coming.presented) return;
    dropComing();
    const mine: OnItsWay = {
      id,
      by: share,
      download: new AbortController(),
      record: recordOpening({ way: "share", from }),
      presented: false,
    };
    coming = mine;
    const wanted = () => coming === mine;
    try {
      const payload = await read();
      if (!wanted()) return;
      mine.record.typed(documentExtension(payload));
      const shared = await shareDocumentFile(
        id,
        payload,
        () => {
          if (!wanted()) return false;
          mine.presented = true;
          mine.record.shown();
          return true;
        },
        mine.download.signal,
      );
      if (shared || !wanted()) return;
      mine.record.failed(mine.presented ? "sheet" : "download");
      errorToast({ line: cantLine, track: "share-one-sheet: cant line" });
    } catch (error) {
      if (!wanted()) return;
      mine.record.failed("link");
      errorToast({
        line: failureLine(error, cantLine),
        track: "share-one-sheet: toast line",
      });
    } finally {
      if (wanted()) coming = null;
    }
  };

  const share: ShareFile = (id, read) => void start(id, read);
  return share;
}
