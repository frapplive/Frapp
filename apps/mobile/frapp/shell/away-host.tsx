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
  type AwayStretchHold,
} from "@repo/hooks";
import { awayHost } from "@/lib/chat/away-host";
import { ReportAnswerSheet } from "../ask/report-answer-sheet";

/** A summary being reported: its id, and the text the report may carry. */
export interface Reporting {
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
 * Holds "While you were away" (#8298) over the whole app, as web's shell
 * does: an evening on Calendar or in Settings is time in Frapp, which the
 * Channels tab alone would count as time away. The card's report is here
 * too, since it outlives the card, which may be read away under it.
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
        <ReportAnswerSheet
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
