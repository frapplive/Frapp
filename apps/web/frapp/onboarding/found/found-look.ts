import {
  foundingMarkChapter,
  type FoundingChoice,
} from "@repo/hooks/founding";

/** The chapter as the house draws it over its door: its name, letters and logo. */
export function foundingMark(
  choice: FoundingChoice,
  logoUrl: string | null,
): {
  name: string;
  branding: Record<string, unknown>;
  logoUrl: string | null;
} {
  return { ...foundingMarkChapter(choice), logoUrl };
}
