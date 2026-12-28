"use client";

import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Symbol } from "@repo/ui/web/symbol";
import { FindWords } from "@repo/ui/web/find-card";
import { Card } from "../find/cards";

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
            <FindWords
              title={flow.approvalEmail}
              detail={START_WORDS.willEmail}
            />
          </div>
        </Card>
      ) : null}
      <Button
        label={START_WORDS.setUpYourCouncil}
        variant="main"
        wide
        pending={flow.enteringId !== null}
        onClick={flow.enter}
      />
    </>
  );
}
