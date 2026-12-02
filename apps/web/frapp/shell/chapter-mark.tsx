import { orgHidingGreekLettersIn } from "@repo/org-archetypes";
import { resolveChapterMark } from "@repo/validation";
import { cn } from "../ui/cn";

const MARK_SIZE_CLASSES = {
  base: "fr:size-mark fr:text-label",
  large: "fr:size-face-large fr:text-body",
} as const;

/**
 * The chapter's mark: its logo, or its letters on the chapter's colour (the
 * boards' `.mk`). One of the two places that colour is a solid fill, with
 * what is selected. The letters follow the chapter's own rule
 * (`resolveChapterMark`: the short name or the letters it picked, else its
 * initials), never a person's initials. An organization that never shows
 * its Greek letters keeps them out of the mark even where its stored switch
 * was never turned off (P2.6), the rule the current app's crest follows.
 */
export function ChapterMark({
  name,
  branding,
  logoUrl,
  size = "base",
  className,
}: {
  name: string | null | undefined;
  branding?: Record<string, unknown> | null;
  logoUrl?: string | null;
  size?: keyof typeof MARK_SIZE_CLASSES;
  className?: string;
}) {
  const mark = resolveChapterMark({
    logoUrl,
    branding: orgHidingGreekLettersIn(name)
      ? { ...branding, show_greek_letters: false }
      : (branding ?? {}),
    name,
  });
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:grid fr:shrink-0 fr:place-items-center fr:overflow-hidden fr:rounded-tile fr:bg-accent-primary fr:font-bold fr:text-accent-on-primary fr:select-none",
        MARK_SIZE_CLASSES[size],
        className,
      )}
    >
      {mark.logoUrl ? (
        // The chapter's own upload, at whatever size it came: no optimizer
        // sits in front of a signed storage address.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mark.logoUrl}
          alt=""
          className="fr:size-full fr:object-cover"
        />
      ) : (
        mark.text
      )}
    </span>
  );
}
