import { S } from "../ui/symbol";

/**
 * Who will see photos from a locked channel, said before they are added:
 * Add photos, and chat's New album. The lock is the channel list's.
 */
export function AudienceLine({
  lock = true,
  children,
}: {
  /** Off beside a picker that already shows the channel's lock. */
  lock?: boolean;
  children: string;
}) {
  return (
    <p
      role="status"
      className="fr:m-0 fr:flex fr:min-w-0 fr:items-center fr:gap-2 fr:text-label fr:text-text-muted"
    >
      {lock ? (
        <S.lock
          aria-hidden="true"
          className="fr:size-icon-small fr:shrink-0"
        />
      ) : null}
      <span className="fr:min-w-0">{children}</span>
    </p>
  );
}
