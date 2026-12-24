"use client";

import { useId } from "react";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { COUNCIL_TITLE_MAX, START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { Aside } from "../stage";

/** What the founder is on this council: one of its titles, or their own. */
export function TitlePick({ flow }: { flow: CouncilFlow }) {
  const heading = useId();
  return (
    <>
      <Aside>
        <div
          role="group"
          aria-labelledby={heading}
          className="fr:flex fr:flex-col fr:gap-1.5"
        >
          <span id={heading} className="fr:text-meta fr:text-text-muted">
            {START_WORDS.title}
          </span>
          <div className="fr:flex fr:flex-wrap fr:gap-1.5">
            {flow.titles.map(({ key, name }) => (
              <Button
                key={key}
                size="small"
                track="start-council: pick a title"
                variant={flow.titleKey === key ? "main" : "quiet"}
                aria-pressed={flow.titleKey === key}
                onClick={() => flow.pickTitle(key)}
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
      </Aside>
      {flow.ownTitle !== null ? (
        <Field label={START_WORDS.ownTitle}>
          <TextField
            value={flow.ownTitle}
            autoFocus
            autoCapitalize="words"
            autoCorrect="off"
            autoComplete="organization-title"
            maxLength={COUNCIL_TITLE_MAX}
            placeholder={START_WORDS.ownTitleHint}
            enterKeyHint="done"
            onChange={(event) => flow.typeTitle(event.target.value)}
          />
        </Field>
      ) : null}
    </>
  );
}
