"use client";

import { usePathname, useSearchParams } from "@repo/ui/web/page-move";
import { recordAt } from "../shell/opens-as";
import { BidVotePage } from "./bid-vote-page";
import { CodePage } from "./code-page";
import { ProspectPage } from "./prospect-page";
import { signupCodeId } from "./recruitment-address";
import { SignupFormPage } from "./signup-form-page";

/**
 * What Recruitment's address opens over a page (`shell/opens-as.ts`): a
 * prospect, a vote on bids, the sign-up form or one of its codes. Recruitment
 * needn't be the page under it.
 */
export function RecruitmentRecord() {
  const params = useSearchParams();
  const record = recordAt(`${usePathname()}?${params}`);
  const id = record?.id ?? "";
  switch (record?.kind) {
    case "prospect":
      // Another prospect starts the page afresh: no typing carries over.
      return <ProspectPage key={id} prospectId={id} />;
    case "bid-vote":
      return <BidVotePage key={id} voteId={id} />;
    case "signup-form":
      return <SignupFormPage />;
    case "signup-code":
      return <CodePage key={id} codeId={signupCodeId(id)} />;
    default:
      return null;
  }
}
