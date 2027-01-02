/**
 * Resend's default rate limit is low (2 requests/second on the standard
 * tier). Firing a batch of emails as one `Promise.all` turns a healthy
 * provider into a wall of spurious 429s, each reported back as a failed
 * address. Sending this many at once (`mapWithConcurrency`) keeps genuine
 * delivery failures apart from self-inflicted rate limiting. Shared by bulk
 * invites and the interest form's push-up emails (#5977).
 */
export const EMAIL_SEND_CONCURRENCY = 2;
