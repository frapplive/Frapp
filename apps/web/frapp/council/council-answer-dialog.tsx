"use client";

import type { useCouncilAnswer } from "@repo/hooks";
import { ChapterMark } from "../shell/chapter-mark";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * The question an invite or a request to join opens (#8875, #8916), from
 * Needs you and from Settings: a council's invite says what it would see, a
 * chapter's request who is asking. Escape and a click outside leave it
 * waiting, as Not now does. The phone's is
 * `apps/mobile/frapp/council/council-answer-sheet.tsx`.
 */
export function CouncilAnswerDialog({
  answer: { asking, close, answer },
}: {
  answer: ReturnType<typeof useCouncilAnswer>;
}) {
  const invite = asking?.kind === "council";
  return (
    <Dialog
      open={asking !== null}
      onOpenChange={(next) => (next ? undefined : close())}
      track={invite ? "Council invite" : "Council request"}
      lead={
        invite ? (
          <Face name={null} shape="thing" size="large">
            <Symbol name="council" />
          </Face>
        ) : (
          <ChapterMark name={asking?.name} size="wide" tone="neutral" />
        )
      }
      title={asking?.title ?? ""}
      line={asking?.line}
      actions={
        <>
          <div className="fr:mr-auto">
            <Button
              label={asking?.decline ?? ""}
              variant="quiet"
              track="Decline council link"
              onClick={() => answer("declined")}
            />
          </div>
          <Button
            label={asking?.later ?? ""}
            variant="quiet"
            track="Answer council link later"
            onClick={close}
          />
          <Button
            label={asking?.accept ?? ""}
            variant="main"
            track="Accept council link"
            onClick={() => answer("accepted")}
          />
        </>
      }
    >
      {asking?.sees ? (
        <p className="fr:m-0 fr:text-body">{asking.sees}</p>
      ) : asking?.asker ? (
        <Group>
          <Row
            size="compact"
            lead={<Face name={asking.asker.name} size="medium" />}
            title={asking.asker.name}
            meta={asking.asker.detail || undefined}
          />
        </Group>
      ) : undefined}
    </Dialog>
  );
}
