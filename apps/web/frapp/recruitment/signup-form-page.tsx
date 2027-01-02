"use client";

import {
  NEW_QUESTION,
  RECRUITMENT_WORDS,
} from "@repo/hooks/recruitment-settings";
import { RUSH_SIGNUPS_WORDS as WORDS } from "@repo/hooks/rush-signups";
import { useSearchParams } from "@repo/ui/web/page-move";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { InterestFormView, QuestionView } from "../settings/recruitment-form";
import { useAddress } from "../shell/use-address";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { useRecruitmentAccess } from "./use-recruitment-reads";

const QUESTION = WEB_ADDRESS_PARAMS.rush.question;

/**
 * The chapter's sign-up form, to read and to change what it asks: the page
 * Settings › Recruitment draws, over Sign-ups. A question, or a new one, is a
 * level of it (`&question=`), with an arrow back to the form.
 */
export function SignupFormPage() {
  const { trouble } = useRecruitmentAccess();
  const question = useSearchParams().get(QUESTION);
  const address = useAddress();
  const toForm = () => address.close([QUESTION]);
  if (question) {
    return (
      <Pane>
        <PaneHeader
          title={
            question === NEW_QUESTION
              ? RECRUITMENT_WORDS.newQuestion
              : RECRUITMENT_WORDS.question
          }
          back={{ to: WORDS.form, onBack: toForm }}
        />
        <PaneBody>
          {trouble ?? (
            <QuestionView key={question} item={question} onGone={toForm} />
          )}
        </PaneBody>
      </Pane>
    );
  }
  return (
    <Pane>
      <PaneHeader title={WORDS.form} />
      <PaneBody>
        {trouble ?? (
          <InterestFormView
            onOpenQuestion={(item) => address.push({ [QUESTION]: item })}
          />
        )}
      </PaneBody>
    </Pane>
  );
}
