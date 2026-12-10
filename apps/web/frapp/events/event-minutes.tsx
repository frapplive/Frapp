"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type {
  EventMinutes as EventMinutesData,
  MinutesPeople,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_PAGE_COPY,
  WEB_ADDRESS_PARAMS,
  minutesTabAddressValue,
  minutesTabFromAddress,
} from "@repo/validation";
import { pushAddress, replaceAddress } from "@/lib/address/address";
import { ErrorCard } from "../ui/states";
import type { SuggestionFormSeed } from "../tasks/task-form";
import { MinutesNotYet, type MinutesEvent } from "./minutes-not-yet";
import { MinutesTabs, minutesTabsShown } from "./minutes-tabs";
import { SuggestedTaskCard } from "./suggested-task-card";

const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;
const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

/**
 * The minutes' place on an event's page: one slot under the live card and
 * above the excuses, so each step of 3B adds its state here and the page
 * itself changes by a line (#7280, agreed with #7281).
 *
 * Posted minutes draw their tabs (3B2); the tab is held in the address
 * (`&tab=notes`, replaced as it moves) so Back and a shared link keep it,
 * and a Notes row pushes its part (`&part=announcements`), which
 * `events-place.tsx` opens on its own page (3B4). The reader's own draft
 * draws the same tabs (3B7, #7289), and posted minutes lead with the
 * suggested-task card for whoever may create them. Every other state of the
 * minutes (none yet, someone else's, being drafted) is the row or the start
 * card `minutes-not-yet.tsx` draws (3B5, #7281).
 */
export function EventMinutes({
  minutes,
  event,
  people,
  peopleWaiting,
  onAttend,
  onChangeSuggestion,
}: {
  minutes: EventMinutesData;
  event: MinutesEvent;
  /** The People tab's (`useMinutesPeople`), once the minutes are posted. */
  people: MinutesPeople | null;
  /** What People draws while the taker's roster is on its way, or failed. */
  peopleWaiting: ReactNode;
  onAttend: () => void;
  /** A suggested task's Change before creating: the page opens the form. */
  onChangeSuggestion: (seed: SuggestionFormSeed) => void;
}) {
  const params = useSearchParams();
  if (minutes.status === "error") {
    return (
      <ErrorCard
        title={MINUTES_PAGE_COPY.cantLoad}
        error={minutes.error}
        retrying={minutes.retrying}
        onRetry={minutes.retry}
      />
    );
  }
  if (minutes.status !== "posted" && minutes.status !== "draft") {
    return <MinutesNotYet event={event} />;
  }
  const tabs = minutesTabsShown(minutes.tabs, people);
  const tab = minutesTabFromAddress(params.get(TAB_PARAM), tabs);
  if (!tab) return null;
  return (
    <>
      {minutes.status === "posted" ? (
        <SuggestedTaskCard
          meeting={minutes.meeting}
          onChangeFirst={onChangeSuggestion}
        />
      ) : null}
      <MinutesTabs
        minutes={minutes}
        people={people}
        peopleWaiting={peopleWaiting}
        onAttend={onAttend}
        tab={tab}
        onTab={(next) =>
          replaceAddress({
            [TAB_PARAM]: minutesTabAddressValue(next, tabs),
          })
        }
        onOpenPart={(part) => pushAddress({ [PART_PARAM]: part })}
      />
    </>
  );
}
