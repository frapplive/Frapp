"use client";

import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Symbol } from "@repo/ui/web/symbol";
import { Card, RowWords } from "../find/cards";

/** The council is there. Where its approval goes, and into it meanwhile. */
export function Waiting({ flow }: { flow: CouncilFlow }) {
  return (
    <>
      {flow.approvalEmail ? (
        <Card>
          <div className="fr:flex fr:items-center fr:gap-3 fr:px-3.5 fr:py-3 fr:text-text">
            <Symbol
              name="email"
              size="regular"
              className="fr:text-text-muted"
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
        {START_WORDS.setUpYourCouncil}
      </Button>
    </>
  );
}
