"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  useActiveChapterId,
  useAwayStretch,
  useViewerUserId,
  type AwayHost,
  type AwayStretchHold,
} from "@repo/hooks";
import { ReportAnswerDialog } from "../ask/report-answer-dialog";

/**
 * How the browser keeps the last visit "While you were away" counts from,
 * and knows Frapp is in front (`useAwayStretch`): one record for every tab,
 * so a tab brought back while another was in use has not been away. Blocked
 * storage reads as a first visit, which shows no card.
 */
const awayHost: AwayHost = {
  read: async (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write: (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* Best effort: a later visit is recorded, and the card waits for it. */
    }
  },
  isShowing: () => document.visibilityState === "visible",
  onShowingChange: (listener) => {
    const onChange = () => listener(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  },
};

/** A summary being reported: its id, and the text the report may carry. */
interface Reporting {
  summaryId: string;
  receipt: string | null;
  onReported: () => void;
}

const AwayContext = createContext<{
  hold: AwayStretchHold;
  report: (reporting: Reporting) => void;
} | null>(null);

/** The time away the shell holds, or null outside it (a list in a spec). */
export function useAway() {
  return useContext(AwayContext);
}

/**
 * Holds "While you were away" (#8298) for the whole shell: the time away and
 * its summary, so the card in a narrow window's channel list goes on from
 * where it was each time it opens, and its report, which outlives the card.
 */
export function AwayHostProvider({ children }: { children: ReactNode }) {
  const hold = useAwayStretch({
    viewerId: useViewerUserId(),
    chapterId: useActiveChapterId(),
    watching: true,
    host: awayHost,
  });
  const [reporting, setReporting] = useState<Reporting | null>(null);
  const value = useMemo(() => ({ hold, report: setReporting }), [hold]);
  return (
    <AwayContext value={value}>
      {children}
      {reporting ? (
        <ReportAnswerDialog
          subject="chat_summary"
          askId={reporting.summaryId}
          receipt={reporting.receipt}
          onClose={() => setReporting(null)}
          onReported={reporting.onReported}
        />
      ) : null}
    </AwayContext>
  );
}
