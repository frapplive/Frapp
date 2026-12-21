import { chapterMarkFor } from "@repo/hooks/chapter-identity";
import { cn } from "../ui/cn";

/**
 * `accent`: the space's own mark, on its colour. `neutral`: another
 * chapter's, listed in this space (a council's Chapters, #6071), on the
 * neutral tile a thing's face sits on: the space's colour marks only its
 * own mark and what is selected (rulebook § Colour), never another
 * group's.
 */
const MARK_TONE_CLASSES = {
  accent: "fr:bg-accent-primary fr:text-accent-on-primary",
  neutral: "fr:bg-fill-active fr:text-text",
} as const;

/** `wide`: another chapter's in a list, its letters never cut (`markWide`). */
const MARK_SIZE_CLASSES = {
  base: "fr:size-mark fr:text-label",
  wide: "fr:h-mark fr:min-w-mark-wide fr:px-1 fr:text-meta fr:whitespace-nowrap",
  large: "fr:size-face-large fr:text-body",
} as const;

/**
 * The chapter's mark: its logo, or its letters on the chapter's colour (the
 * boards' `.mk`). One of the two places that colour is a solid fill, with
 * what is selected. The letters follow the chapter's own rule
 * (`resolveChapterMark`: the short name or the letters it picked, else its
 * initials), never a person's initials, and an organization that never
 * shows its Greek letters keeps them out of it (P2.6). All of that is
 * `chapterMarkFor` in `@repo/hooks`, the function the current app's crest
 * reads too.
 */
export function ChapterMark({
  name,
  branding,
  logoUrl,
  text,
  size = "base",
  tone = "accent",
  className,
}: {
  name: string | null | undefined;
  /**
   * The letters, where the caller already has the chapter's resolved mark
   * (the public interest form's `mark_text`) rather than its branding.
   */
  text?: string | null;
  branding?: Record<string, unknown> | null;
  logoUrl?: string | null;
  size?: keyof typeof MARK_SIZE_CLASSES;
  tone?: keyof typeof MARK_TONE_CLASSES;
  className?: string;
}) {
  const mark = chapterMarkFor({ name, logo_url: logoUrl, branding });
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:grid fr:shrink-0 fr:place-items-center fr:overflow-hidden fr:rounded-tile fr:font-bold fr:select-none",
        MARK_TONE_CLASSES[tone],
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
          // The mark is chrome, not a picture to drag out (#6721).
          draggable={false}
          className="fr:size-full fr:object-cover"
        />
      ) : (
        (text ?? mark.text)
      )}
    </span>
  );
}
