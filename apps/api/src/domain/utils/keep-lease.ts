/** A claimed row's lease, as the worker that holds it keeps it. */
export interface KeptLease {
  /** When the lease the claim wrote runs out. */
  heldUntil: number;
  /** How far past now each renewal moves it. */
  leaseMs: number;
  /** How often it is renewed; the lease should outlast several. */
  beatMs: number;
  now: () => Date;
  /** Writes the renewal. False when the row isn't this worker's any more. */
  renew: (at: Date) => Promise<boolean>;
  /** A renewal that couldn't be written (the database unreachable). */
  onRenewalFailed: (error: unknown) => void;
  /**
   * The lease went to someone else, or ran out with no renewal written, so it
   * may have: stop working. Can be told more than once.
   */
  onLost: () => void;
}

/**
 * Renews a claimed row's lease while its worker runs, so the lease can be much
 * shorter than the work and a worker that died is soon replaced. Returns what
 * ends it.
 */
export function keepLease(lease: KeptLease): () => void {
  let { heldUntil } = lease;
  const beat = setInterval(() => {
    const at = lease.now();
    if (at.getTime() >= heldUntil) {
      lease.onLost();
      return;
    }
    lease
      .renew(at)
      .then((held) => {
        if (held) heldUntil = at.getTime() + lease.leaseMs;
        else lease.onLost();
      })
      .catch(lease.onRenewalFailed);
  }, lease.beatMs);
  beat.unref?.();
  return () => clearInterval(beat);
}
