import { cn } from "./cn";
import { S } from "./symbol";

/**
 * The round play mark over a video's first frame: a sent video's tile, a
 * video link's card, a video's thumbnail in the viewer's strip. One mark, so
 * a sent video and a YouTube link read as the same control. Its parent is
 * `relative`; the mark centres itself and takes no presses.
 */
export function PlayMark({ small = false }: { small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:pointer-events-none fr:absolute fr:inset-0 fr:m-auto fr:flex fr:items-center fr:justify-center fr:rounded-full fr:bg-float fr:text-text fr:shadow-bar",
        small ? "fr:size-icon-large" : "fr:size-control-large",
      )}
    >
      <S.play className={small ? "fr:size-icon-small" : "fr:size-icon-large"} />
    </span>
  );
}
