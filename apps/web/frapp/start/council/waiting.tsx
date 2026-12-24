"use client";

import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { COUNCIL_SETUP_TITLE, START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { S } from "../../ui/symbol";
import { Card, RowWords } from "../find/cards";

/** The council is there. Where its approval goes, and into it meanwhile. */
export function Waiting({ flow }: { flow: CouncilFlow }) {
  return (
    <>
      {flow.approvalEmail ? (
        <Card>
          <div className="fr:flex fr:items-center fr:gap-3 fr:px-3.5 fr:py-3 fr:text-text">
            <S.email
              aria-hidden="true"
              className="fr:size-icon fr:shrink-0 fr:text-text-muted"
            />
            <RowWords
              title={flow.approvalEmail}
              detail={START_WORDS.willEmail}
            />
          </div>
        </Card>
      ) : null}
      <Button
        variant="main"
        className="fr:w-full"
        pending={flow.enteringId !== null}
        onClick={flow.enter}
      >
        {COUNCIL_SETUP_TITLE}
      </Button>
    </>
  );
}
