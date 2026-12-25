/**
 * A video's length on the corner of its picture: one waiting in the message
 * box, and one sent. Its parent is `relative`, and says the length itself
 * where it should be read out.
 */
export function VideoLength({ length }: { length: string | null }) {
  if (!length) return null;
  return (
    <span
      aria-hidden="true"
      className="fr:absolute fr:right-1.5 fr:bottom-1.5 fr:rounded-chip fr:bg-float fr:px-1.5 fr:text-small fr:text-text fr:tabular-nums"
    >
      {length}
    </span>
  );
}
