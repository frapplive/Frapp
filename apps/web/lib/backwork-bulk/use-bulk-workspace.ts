"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  useConfirmBackworkUpload,
  useRequestBackworkUploadUrl,
} from "@repo/hooks";
import {
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  inspectUploadFile,
} from "@repo/validation";
import { toast } from "@/lib/hooks/use-toast";
import type { CollectedFiles } from "@/lib/bulk-upload/collect-files";
import type { ItemStatus } from "@/lib/bulk-upload/queue";
import { EMPTY_FIELDS, type BulkFields } from "./fields";
import type { BoxesByPage } from "./geometry";
import { mustFlatten } from "./finish";
import { documentFields, takeStagedBulkUpload } from "./handoff";
import { getBulkSession } from "./session";
import { useSuggestedBoxes } from "./use-suggested-boxes";

/**
 * Backwork bulk upload's workspace (#3499), as both trees draw it: the
 * batch (`session.ts`, which outlives the page), the document in hand with
 * its fields and its boxes (suggested from its own text as it opens, then
 * the member's), Save and next, Save all the rest (#5252), adding files,
 * and each page's image for the editor. Today's `BulkUploadPage` and the new
 * look's (3C13, #7305) draw it, so one batch reads the same in both.
 *
 * `allowed` is whether a paid write may be made now (the chapter's plan, the
 * connection): nothing is submitted while it isn't.
 */
export function useBulkWorkspace({
  userId,
  chapterId,
  allowed,
}: {
  userId: string;
  chapterId: string;
  allowed: boolean;
}) {
  const requestUpload = useRequestBackworkUploadUrl();
  const confirmUpload = useConfirmBackworkUpload();
  // The batch belongs to the chapter, not to this mount (`session.ts`):
  // leaving and coming back shows the same list.
  const [session] = useState(() => getBulkSession(userId, chapterId));
  const queue = session.queue;
  useEffect(() => {
    session.bind({ requestUpload, confirmUpload });
  });
  useEffect(() => {
    session.setOnScreen(true);
    queue.open();
    return () => {
      session.setOnScreen(false);
      const pendingCount = queue.pendingUploads();
      // An ended batch (chapter switch, sign-out) uploads nothing more.
      if (pendingCount > 0 && !session.ended()) {
        toast({
          title: `Finishing ${pendingCount} ${pendingCount === 1 ? "upload" : "uploads"}`,
          description: "They keep uploading while this tab is open. Come back to Bulk upload to check on them.",
        });
      }
      queue.close();
    };
  }, [session, queue]);

  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const current = snapshot.items.find((it) => it.id === snapshot.currentId) ?? null;

  const [sticky, setSticky] = useState<BulkFields>(EMPTY_FIELDS);
  const [fields, setFields] = useState<BulkFields>(EMPTY_FIELDS);
  const [boxes, setBoxes] = useState<BoxesByPage>({});
  const [formFor, setFormFor] = useState<string | null>(null);
  if (current && formFor !== current.id) {
    setFormFor(current.id);
    // A Student Copy sent from the one-file sheet keeps what was typed there
    // over the batch's sticky fields (`handoff.ts`).
    setFields(documentFields(sticky, current.file));
    setBoxes({});
  }

  // Boxes suggested from the document's own text (`suggest-boxes.ts`). The
  // editor opens, and the document can be saved, only once they are on: so
  // the editor's undo starts from them, and nothing is saved before the
  // search has had its say.
  const suggestion = useSuggestedBoxes(current);
  const [suggestedFor, setSuggestedFor] = useState<string | null>(null);
  if (current && suggestion && suggestedFor !== current.id) {
    setSuggestedFor(current.id);
    setBoxes(suggestion.boxes);
  }
  const searched = !!current && suggestedFor === current.id;

  // "Save the rest" (#5252, Paul 2026-11-16): every document left in the
  // queue is saved with its suggested boxes, without opening each one. Each
  // lands in the table as a draft waiting for its uploader's "Check pages",
  // and the AI fill reads it only after that check. Ends when nothing is
  // left to review, so files dropped later are opened one by one again.
  const [savingRest, setSavingRest] = useState(false);
  if (savingRest && !current) setSavingRest(false);
  const savingStopped = savingRest && current?.status === "failed";
  useEffect(() => {
    if (!savingRest || !current || current.status !== "ready" || !searched || !allowed) return;
    queue.submit(current.id, {
      fields,
      boxes,
      flatten: mustFlatten(fields, boxes),
      unchecked: true,
    });
  }, [savingRest, current, searched, allowed, queue, fields, boxes]);

  function saveRest() {
    if (!allowed) return;
    // What was typed for this document carries to the rest, as Save and next
    // would carry it to the next one.
    setSticky({ ...fields, title: "", assignment_number: "" });
    setSavingRest(true);
  }

  const pending = snapshot.items.some((it) =>
    (["queued", "preparing", "ready", "waiting", "finishing"] as ItemStatus[]).includes(it.status),
  );

  const addCollected = useCallback(
    ({ files, skipped, unreadable = 0 }: CollectedFiles) => {
      const accepted: File[] = [];
      let tooLarge = 0;
      let unnamed = 0;
      for (const file of files) {
        const inspected = inspectUploadFile("document", file, MAX_BACKWORK_UPLOAD_BYTES);
        if (inspected.ok) accepted.push(file);
        else if (inspected.reason === "size") tooLarge += 1;
        else unnamed += 1;
      }
      if (accepted.length > 0) queue.add(accepted);
      const notes = [
        skipped > 0 ? `${skipped} non-PDF ${skipped === 1 ? "file" : "files"} skipped` : null,
        tooLarge > 0 ? `${tooLarge} over ${MAX_BACKWORK_UPLOAD_LABEL} skipped` : null,
        unnamed > 0
          ? `${unnamed} ${unnamed === 1 ? "PDF" : "PDFs"} without a .pdf name skipped. Rename and add again`
          : null,
        unreadable > 0 ? `${unreadable} couldn't be read from your device` : null,
      ].filter(Boolean);
      if (notes.length > 0) {
        toast({
          title: accepted.length > 0 ? `Added ${accepted.length} PDFs` : "No PDFs added",
          description: notes.join(". ") + ".",
        });
      } else if (files.length === 0) {
        // Nothing at all, or only the operating system's own files
        // (.DS_Store), which the walk drops without counting.
        toast({ title: "No PDFs added", description: "There were no files in what you dropped." });
      }
    },
    [queue],
  );

  // Files dropped or picked on `/backwork` (`handoff.ts`). Taken once, so a
  // remount (Strict Mode, coming back later) doesn't queue them twice.
  useEffect(() => {
    const staged = takeStagedBulkUpload();
    if (staged) addCollected(staged);
  }, [addCollected]);

  const loadPreview = useCallback(
    async (page: number) => {
      const prepared = current?.prepared;
      if (!prepared) throw new Error("Not loaded yet.");
      let preview = prepared.previews.get(page);
      if (!preview) {
        const { renderPagePreview } = await import("@/lib/backwork-bulk/pdf");
        const rendering = renderPagePreview(prepared.doc, page);
        prepared.previews.set(page, rendering);
        // A failed render isn't kept, so coming back to the page tries again.
        rendering.catch(() => {
          if (prepared.previews.get(page) === rendering) prepared.previews.delete(page);
        });
        preview = rendering;
      }
      return preview;
    },
    [current?.prepared],
  );

  function submitCurrent() {
    if (!current || current.status !== "ready" || !searched || !allowed) return;
    const flatten = mustFlatten(fields, boxes);
    queue.submit(current.id, { fields, boxes, flatten });
    // Everything but the per-document fields carries to the next document.
    setSticky({ ...fields, title: "", assignment_number: "" });
  }

  const counts = useMemo(() => {
    const done = snapshot.items.filter((it) => it.status === "done").length;
    const failed = snapshot.items.filter((it) => it.status === "failed").length;
    return { total: snapshot.items.length, done, failed };
  }, [snapshot.items]);


  return {
    session,
    queue,
    snapshot,
    current,
    fields,
    setFields,
    boxes,
    setBoxes,
    suggestion,
    searched,
    savingRest,
    setSavingRest,
    savingStopped,
    saveRest,
    pending,
    addCollected,
    loadPreview,
    submitCurrent,
    counts,
    flatten: mustFlatten(fields, boxes),
  };
}
