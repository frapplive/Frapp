import { ASK_COPY, ASK_NAME_PARTS } from "@repo/validation";
import { cn } from "./cn";

export type WordmarkRole = "display" | "title" | "body" | "label";

const ROLE_CLASS: Record<WordmarkRole, string> = {
  display: "fr:text-display",
  title: "fr:text-title",
  body: "fr:text-body",
  label: "fr:text-label",
};

/**
 * Frapp Intelligence's own wordmark (#8548): "Frapp" in Figtree 600 and
 * `color.text`, a space, "Intelligence" in Figtree 300 and `color.houseGold`.
 * One line, cut with an ellipsis like any title; a screen reader hears
 * "Frapp Intelligence" as one name.
 */
export function Wordmark({
  role = "body",
  className,
}: {
  role?: WordmarkRole;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "fr:inline-block fr:max-w-full fr:truncate fr:align-baseline",
        ROLE_CLASS[role],
        className,
      )}
    >
      <span className="fr:sr-only">{ASK_COPY.name}</span>
      <span aria-hidden="true">
        <span className="fr:font-semibold fr:text-text">
          {ASK_NAME_PARTS[0]}
        </span>{" "}
        <span className="fr:font-light fr:text-house-gold">
          {ASK_NAME_PARTS[1]}
        </span>
      </span>
    </span>
  );
}
