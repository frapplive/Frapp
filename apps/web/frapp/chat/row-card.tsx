import { cn } from "../ui/cn";
import { MessageCard } from "./message-card";
import type { RowParts } from "./use-row-parts";

/** A message's card, on the speaker's side, dimmed while it is on its way. */
export function RowCard({
  parts: { message, card, kit, own, sending },
}: {
  parts: RowParts;
}) {
  if (!card) return null;
  return (
    <div
      className={cn(
        "fr:flex fr:w-full fr:flex-col",
        own ? "fr:items-end" : "fr:items-start",
        sending && "fr:opacity-in-flight",
      )}
    >
      <MessageCard message={message} card={card} kit={kit} />
    </div>
  );
}
