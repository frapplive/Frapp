"use client";

import Link from "next/link";
import { useFileFacts } from "@repo/hooks/file-facts";
import {
  RESOURCES_WORDS,
  type ResourceDocumentRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { eventWebHref } from "@repo/validation";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { cn } from "../ui/cn";
import { Skeleton, SkeletonLine } from "../ui/states";

/**
 * What a file says about itself (`@repo/hooks/file-facts`, which the phone's
 * twin draws too): its event or folder, who added it and when, then who can
 * see it, a chip for each role and person (Paul, 2026-12-21: "show roles or
 * names, not whatever this is"). Under the open file's name and in Details.
 */
export function FileFacts({
  doc,
  index,
  onLeave,
}: {
  doc: ResourceDocumentRow;
  index: ResourcesIndex;
  /** The event was pressed: the panel closes as its page opens. */
  onLeave?: () => void;
}) {
  const { facts, readers } = useFileFacts(doc, index);
  return (
    <div className="fr:flex fr:flex-col fr:gap-3 fr:text-label">
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-2">
        {facts.map((fact) => (
          <div key={fact.label} className="fr:flex fr:items-baseline fr:gap-5">
            <dt className="fr:shrink-0 fr:text-text-muted">{fact.label}</dt>
            <dd className="fr:m-0 fr:ml-auto fr:min-w-0 fr:truncate fr:text-right fr:text-text">
              {fact.eventId ? (
                <Link
                  href={eventWebHref(fact.eventId)}
                  onClick={onLeave}
                  className={cn(
                    "fr:rounded-chip fr:font-semibold fr:text-accent-text fr:hover:underline",
                    FOCUS_CLASS,
                  )}
                >
                  {fact.value}
                </Link>
              ) : (
                fact.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div className="fr:flex fr:flex-col fr:gap-2 fr:border-t fr:border-line fr:pt-3">
        <p className="fr:m-0 fr:text-text-muted">
          {RESOURCES_WORDS.detailsWho}
        </p>
        {readers ? (
          <ul
            aria-label={RESOURCES_WORDS.detailsWho}
            className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0"
          >
            {readers.map((reader) => (
              <li key={reader.key} className="fr:flex fr:max-w-full">
                <Chip
                  className="fr:max-w-full"
                  lead={
                    reader.look ? (
                      <Face
                        name={reader.name}
                        src={reader.look.src}
                        tint={reader.look.tint}
                        size="small"
                      />
                    ) : undefined
                  }
                >
                  <span className="fr:truncate">{reader.name}</span>
                </Chip>
              </li>
            ))}
          </ul>
        ) : (
          <Skeleton
            label={RESOURCES_WORDS.loadingDetails}
            className="fr:flex fr:h-chip fr:items-center"
          >
            <SkeletonLine width="medium" />
          </Skeleton>
        )}
      </div>
    </div>
  );
}
