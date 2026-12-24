/**
 * Signs a demo login in on the web, for the scripts here that open it signed
 * in. The words are `START_WORDS` in `@repo/validation`, which these scripts
 * can't import: a change there is made here too, and the wait below fails
 * loudly if it isn't.
 */

const AGREE = "Agree and continue";

/** The one button of the Terms page, which stands in front of every route. */
export const agreeButton = (page) => page.getByRole("button", { name: AGREE });

/** Agrees to the Terms, which a seeded login has never accepted (#2302). */
async function agreeToTermsIfAsked(page) {
  const agree = agreeButton(page);
  const asked = await agree.waitFor({ timeout: 8000 }).then(
    () => true,
    () => false,
  );
  if (!asked) return;
  await agree.click();
  await agree.waitFor({ state: "detached", timeout: 30_000 });
  console.log("  agreed to the Terms for the demo login");
}

export async function signInOnWeb(page, { url, email, password, chapterId }) {
  // `networkidle`, not `domcontentloaded`: against `next dev` the buttons are
  // drawn by the server well before they answer a press.
  await page.goto(`${url}/sign-in`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByRole("button", { name: "Have a password?" }).click();
  // By role: the last step's own field and button stay a moment, hidden from
  // this.
  await page.locator('input[type="password"]').waitFor();
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await Promise.all([
    page.waitForURL((at) => !at.pathname.startsWith("/sign-in"), {
      timeout: 60_000,
    }),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  await agreeToTermsIfAsked(page);
  // The open chapter lives in a store only the chapter picker writes, so a
  // fresh sign-in leaves every chapter query off. A login with one chapter
  // gets that one from the server anyway, so this can't disagree with it.
  await page.evaluate((activeChapterId) => {
    localStorage.setItem(
      "frapp-active-chapter",
      JSON.stringify({
        state: { activeChapterId, hasHydrated: true },
        version: 0,
      }),
    );
  }, chapterId);
}
