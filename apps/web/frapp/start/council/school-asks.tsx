"use client";

import { useId } from "react";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { Card, CardRow, Opens, RowWords } from "../find/cards";
import { StepForm } from "../sign-in-steps";
import { Later, Refused } from "../words";

/** An address at the school, which finds it and is sent the code. */
export function SchoolEmail({ flow }: { flow: CouncilFlow }) {
  const { form } = flow;
  const why = useId();
  return (
    <>
      <StepForm onSubmit={flow.send}>
        <Field label={START_WORDS.schoolEmail} wrong={form.error && why}>
          <TextField
            type="email"
            name="email"
            value={form.email}
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="email"
            placeholder={START_WORDS.schoolEmailHint}
            enterKeyHint="send"
            // Never disabled during the send: a phone's keyboard stays up for
            // the code.
            onChange={(event) => flow.typeEmail(event.target.value)}
          />
        </Field>
        <Refused id={why}>{form.error}</Refused>
        <Button
          type="submit"
          variant="main"
          className="fr:w-full"
          pending={flow.busy}
          // Greyed only for the wait between codes: an address that isn't one
          // yet is answered under the field, as at sign-in.
          unmet={form.email.trim() ? form.main.unmet : null}
        >
          {START_WORDS.sendCode}
        </Button>
      </StepForm>
      <Later
        label={START_WORDS.schoolMissing}
        href={START_WORDS.schoolMissingMail}
      />
    </>
  );
}

/** Several schools it could be. A press is the answer, and goes on. */
export function Campuses({ flow }: { flow: CouncilFlow }) {
  return (
    <Card>
      {flow.campuses.map(({ id, name }, index) => (
        <CardRow
          key={id}
          track="start-council: pick a school"
          label={name}
          ruled={index > 0}
          onClick={() => flow.pickCampus(id)}
        >
          <RowWords title={name} />
          <Opens />
        </CardRow>
      ))}
    </Card>
  );
}
