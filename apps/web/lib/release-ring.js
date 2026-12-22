/**
 * Which build of the web app a browser is served (#7339;
 * `spec/behavior/release-rings.md` § On the web).
 *
 * Everyone opens `app.frapp.live`. A browser that carries the ring cookie is
 * answered there by the newest build, which Vercel also holds at
 * `BETA_HOST`; every other browser gets the released one. So nothing a member
 * sees or shares names the second address, and their sign-in, drafts and
 * installed desktop app stay on one origin.
 *
 * Plain JavaScript because `next.config.js` loads it with Node.
 */

/** Where every member opens the web app, whichever build answers. */
export const APP_HOST = "app.frapp.live";

/** Where the newest build is held. Members never see it. */
export const BETA_HOST = "beta.app.frapp.live";

export const RING_COOKIE = "frapp_ring";
export const RING_COOKIE_BETA = "beta";

/**
 * `next.config.js` `rewrites()` entries that go before the app's own files:
 * the build at `APP_HOST` hands a beta browser's every request, the page's
 * scripts included, to the build at `BETA_HOST`. That build is asked under
 * its own host, so the same rule never matches there twice.
 */
export function betaRingRewrites() {
  return [
    {
      source: "/:path*",
      has: [
        { type: /** @type {const} */ ("host"), value: APP_HOST },
        {
          type: /** @type {const} */ ("cookie"),
          key: RING_COOKIE,
          value: RING_COOKIE_BETA,
        },
      ],
      destination: `https://${BETA_HOST}/:path*`,
    },
  ];
}

/**
 * `next.config.js` `headers()` and `redirects()` entries, held to the requests
 * this build answers itself. Next applies both before the rewrite above, so
 * without this a beta page would get the released build's redirects and
 * headers too, and two builds that disagree on a redirect would loop.
 *
 * @param {(object & { has?: any[], missing?: any[] })[]} routes
 */
export function answeredHere(routes) {
  const beta = { type: "cookie", key: RING_COOKIE, value: RING_COOKIE_BETA };
  return routes.flatMap((route) => [
    { ...route, missing: [...(route.missing ?? []), beta] },
    {
      ...route,
      has: [...(route.has ?? []), { type: "host", value: BETA_HOST }],
    },
  ]);
}

/**
 * Whether `betaRingRewrites` hands this request on. The proxy runs before the
 * rewrites, so it asks this first and leaves the session check to the build
 * that answers.
 *
 * @param {string | null} host
 * @param {string | undefined} ringCookie
 */
export function isHandedToBeta(host, ringCookie) {
  return host === APP_HOST && ringCookie === RING_COOKIE_BETA;
}

/**
 * The address as the member's browser has it. The beta build is asked under
 * `BETA_HOST`, so a redirect built on the request's own address would leave
 * `APP_HOST`, and the sign-in with it.
 *
 * @param {string} requestUrl
 */
export function memberUrl(requestUrl) {
  const url = new URL(requestUrl);
  if (url.host === BETA_HOST) url.host = APP_HOST;
  return url;
}
