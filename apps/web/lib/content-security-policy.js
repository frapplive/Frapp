/**
 * The web app's `Content-Security-Policy` (#6410). It sets `frame-src` and
 * nothing else, so the only thing it limits is what this app may draw in an
 * iframe; scripts, styles and connections are not under a policy yet.
 *
 * What may be framed, and why each is here:
 *
 * - The three video players a chat link's card plays inline
 *   (`spec/behavior/chat/README.md` § Link previews and embeds). These are
 *   exactly the origins `videoEmbedOrigin` gives for each provider in
 *   `@repo/validation` (`video-embed.ts`); `content-security-policy.spec.ts`
 *   fails when the two lists drift. Plain JavaScript and a copy rather than an
 *   import because `next.config.js` loads this with Node, and
 *   `@repo/validation`'s "import" condition is TypeScript source.
 * - Stripe.js's documented `frame-src`. Its one consumer, dues's payment form,
 *   was removed with the dues front end (#7928); dropping these hosts is
 *   #7930, as a security change of its own.
 * - Google's Drive Picker, which draws its dialog in a `docs.google.com`
 *   frame when an officer connects a chapter's Drive folder
 *   (`lib/google-drive-picker.ts`): Google's documented `frame-src` for it.
 *
 * A new third-party frame anywhere in the app needs its origin here, or the
 * browser refuses it.
 */
export const VIDEO_PLAYER_ORIGINS = Object.freeze([
  "https://www.youtube-nocookie.com",
  "https://www.instagram.com",
  "https://www.tiktok.com",
]);

export const STRIPE_FRAME_ORIGINS = Object.freeze([
  "https://js.stripe.com",
  "https://*.js.stripe.com",
  "https://hooks.stripe.com",
]);

export const GOOGLE_PICKER_FRAME_ORIGINS = Object.freeze([
  "https://docs.google.com",
]);

export const CONTENT_SECURITY_POLICY = `frame-src 'self' ${[
  ...VIDEO_PLAYER_ORIGINS,
  ...STRIPE_FRAME_ORIGINS,
  ...GOOGLE_PICKER_FRAME_ORIGINS,
].join(" ")}`;

/** `next.config.js` `headers()` entries: the policy on every path. */
export function contentSecurityPolicyHeaders() {
  return [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
      ],
    },
  ];
}
