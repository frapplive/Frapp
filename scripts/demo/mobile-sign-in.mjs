/**
 * Signs a demo login in to the phone app, run as react-native-web, for the
 * scripts here that open it signed in. The words are `START_WORDS` in
 * `@repo/validation`, which these scripts can't import: a change there is
 * made here too, and the wait below fails loudly if it isn't.
 */

const AGREE = "Agree and continue";

/**
 * Chat's channel list has loaded: the #general row, not a section header.
 * Which headers draw depends on how the seed files its channels, while every
 * chapter always has #general. A row is labelled with the channel's bare
 * name, and an unread one as "name, N unread messages". Runs in the page, so
 * it is self-contained.
 */
export const GENERAL_ROW_SHOWN = () =>
  Boolean(document.querySelector('[aria-label="Channels"]')) &&
  Boolean(
    document.querySelector('[aria-label="general"], [aria-label^="general, "]'),
  );

/** Signs in and waits for Chat home, where every fresh open lands. */
export async function signInOnMobile(page, { url, email, password }) {
  await page.goto(`${url}/sign-in`, {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
  });
  // Metro builds the bundle on the first open, so this wait is the long one.
  await page
    .getByText("Continue with email", { exact: true })
    .first()
    .click({ timeout: 120_000 });
  // Sign-in keeps the password form under the address, behind "Have a
  // password?" (`frapp/start/sign-in-steps.tsx`).
  await page
    .getByText("Have a password?", { exact: true })
    .first()
    .click({ timeout: 30_000 });
  await page.locator('input[type="password"]').first().waitFor();
  await page
    .locator('input[type="email"], input[inputmode="email"]')
    .first()
    .fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.getByText("Sign in", { exact: true }).last().click();

  // A seeded login has accepted no Terms (#2302), so the auth gate may ask
  // first.
  const agree = page.getByText(AGREE, { exact: true }).first();
  const home = page.locator('[aria-label="Channels"]').first();
  await agree
    .or(home)
    .first()
    .waitFor({ timeout: 60_000 })
    .catch(() => {
      throw new Error(
        "timed out waiting for the signed-in app or the Terms prompt (is EXPO_PUBLIC_WEB_SECURE_STORE=1 set?)",
      );
    });
  if (await agree.isVisible()) await agree.click();
  await page.waitForFunction(GENERAL_ROW_SHOWN, null, { timeout: 60_000 });
}
