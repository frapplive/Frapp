"use client";

import { RUSH_SIGNUPS_WORDS as WORDS } from "@repo/hooks/rush-signups";
import { InterestFormView } from "../settings/recruitment-form";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { useRecruitmentAccess } from "./use-recruitment-reads";

/**
 * The chapter's sign-up form, to read and to change what it asks: the page
 * Settings › Recruitment draws, over Sign-ups.
 */
export function SignupFormPage() {
  const { trouble } = useRecruitmentAccess();
  return (
    <Pane>
      <PaneHeader title={WORDS.form} />
      <PaneBody>{trouble ?? <InterestFormView />}</PaneBody>
    </Pane>
  );
}
