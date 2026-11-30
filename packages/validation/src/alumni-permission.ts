// ── Alumni permission ────────────────────────────────────────────────────────

/**
 * The permission the seeded Alumni role holds. Chat no longer reads it: a
 * channel's who-can-see and who-can-post lists decide an alumnus's posts as
 * anyone's (since 2026-11-30; #3722 had made the lists the marker). Mobile
 * still reads it to tell an alumnus apart (`lib/more/donation.ts`).
 */
export const ALUMNI_CHANNEL_PERMISSION = "alumni:post";
