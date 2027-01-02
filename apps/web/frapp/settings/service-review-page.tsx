"use client";

import { SERVICE_REVIEW_WORDS } from "@repo/hooks/points-tools";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ServiceReviewView } from "./points-tools";

/**
 * The service hours waiting for review, beside the page they were pressed on
 * (#7897): Review on a card in a conversation, and the bell's notice. It is
 * the list Settings › Points and hours keeps.
 */
export function ServiceReviewPage() {
  return (
    <Pane aria-label={SERVICE_REVIEW_WORDS.title}>
      <PaneHeader title={SERVICE_REVIEW_WORDS.title} />
      <PaneBody>
        <ServiceReviewView />
      </PaneBody>
    </Pane>
  );
}
