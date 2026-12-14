import {
  ArrowUp,
  Camera,
  Check,
  Mic,
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import { composerAnatomy } from "@repo/theme/tokens";

/**
 * The composer's glyphs on web, by the anatomy's names (#7626). The one file
 * in a registered composer shell's reach that imports them from the icon set:
 * the shells read a part's glyph from here by `composerAnatomy.glyph`, as the
 * phone's read `Symbol` names from it, so the two can't each pick their own
 * (#7629, `packages/eslint-config/ui-pairs.js`).
 */
export const COMPOSER_GLYPH: Record<
  (typeof composerAnatomy.glyph)[keyof typeof composerAnatomy.glyph],
  LucideIcon
> = {
  plus: Plus,
  send: ArrowUp,
  check: Check,
  // The phone's dictation and camera (#7628, #6503); web draws neither,
  // but the anatomy's glyphs are one set.
  mic: Mic,
  close: X,
  camera: Camera,
};
