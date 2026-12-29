"use client";

import { type ReactNode, useId } from "react";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { FindLine, FindRow, FindWords, Opens } from "@repo/ui/web/find-card";
import { Card } from "../find/cards";
import { TermsLine } from "../words";

/**
 * The councils a school can have: the ones on Frapp already, each asked to
 * join from its row, over the Terms that asking agrees to, and the ones there
 * are to start.
 */
export function WhichCouncil({ flow }: { flow: CouncilFlow }) {
  const { existing, types } = flow;
  const start = (
    <Card>
      {types.map(({ type, label }, index) => (
        <FindRow
          key={type}
          track="start-council: pick a council"
          label={label}
          ruled={index > 0}
          onClick={() => flow.pickType(type)}
        >
          <FindWords title={label} />
          <Opens />
        </FindRow>
      ))}
    </Card>
  );
  if (existing.length === 0) return start;
  return (
    <>
      <Named title={START_WORDS.councilsThere}>
        <Card>
          {existing.map((council, index) => {
            const { id, name, started_by_name: by, standing } = council;
            const mine = standing === "member";
            const words = mine
              ? START_WORDS.openCouncil
              : standing === "asked"
                ? START_WORDS.asked
                : START_WORDS.ask;
            return (
              <FindLine key={id} ruled={index > 0}>
                <FindWords
                  title={name}
                  detail={by ? START_WORDS.startedBy(by) : null}
                />
                <Button
                  label={words}
                  says={`${words}, ${name}`}
                  track={
                    mine ? "start-council: open" : "start-council: ask to join"
                  }
                  pending={
                    standing === "asked" ||
                    flow.askingId === id ||
                    flow.enteringId === id
                  }
                  onClick={() =>
                    mine ? flow.enterOther(council) : flow.ask(council)
                  }
                />
              </FindLine>
            );
          })}
        </Card>
        {existing.some(({ standing }) => standing !== "member") ? (
          <TermsLine />
        ) : null}
      </Named>
      <Named title={START_WORDS.councilsNew}>{start}</Named>
    </>
  );
}

function Named({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="fr:flex fr:flex-col fr:gap-1.5"
    >
      <h2
        id={heading}
        className="fr:m-0 fr:px-3.5 fr:text-meta fr:font-semibold fr:text-text-muted"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
