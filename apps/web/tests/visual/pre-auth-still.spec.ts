import { expect, test, type Page } from "@playwright/test";

/**
 * Nothing on sign-in moves when an answer comes in (#8311): not the field, not
 * what is over or under it, as a refusal appears or as typing takes it away.
 * A labelled field's refusal stands in its label's place (`Field`'s `wrong`),
 * and the code's line has a place before it says anything (`Refused` in
 * `frapp/start/words.tsx`). Find your chapter, an invite and the name step use
 * both too. Auth's answers are the test's own.
 */

/**
 * Where each thing that can be seen on the step stands. A label and the
 * refusal in its place are one line, whichever of them shows: the other is
 * kept for screen readers alone, a pixel tall.
 */
const places = (page: Page) =>
  page
    .locator(
      'main :is(h1, label, [role="alert"], input, button):not([aria-hidden] *)',
    )
    .evaluateAll((all) =>
      all.flatMap((one) => {
        const { top, height } = one.getBoundingClientRect();
        const line = one.matches('label, [role="alert"]');
        if (line && height <= 1) return [];
        return `${line ? "LINE" : one.tagName} ${top.toFixed(1)} ${height.toFixed(1)}`;
      }),
    );

for (const [width, height] of [
  [1280, 800],
  [390, 844],
  [320, 568],
] as const) {
  test(`a refusal on /sign-in moves nothing at ${width}×${height}`, async ({
    page,
  }) => {
    await page.route("**/auth/v1/otp**", (route) =>
      route.fulfill({ json: {} }),
    );
    await page.route("**/auth/v1/verify**", (route) =>
      route.fulfill({
        status: 403,
        json: { code: "otp_expired", message: "Token has expired" },
      }),
    );
    await page.setViewportSize({ width, height });
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Continue with email" }).click();

    const refused = page.getByRole("alert").filter({ hasText: /\S/ });
    const stands = async (field: string, typed: string, act: () => unknown) => {
      const box = page.getByRole("textbox", { name: field, exact: true });
      await expect(box).toHaveCount(1);
      await box.fill(typed.slice(0, -1));
      const before = await places(page);
      await box.press("End");
      await box.pressSequentially(typed.slice(-1));
      await act();
      await expect(refused).toBeVisible();
      expect(await places(page), `${field}, refused`).toEqual(before);
      await box.pressSequentially("1");
      await expect(refused).toHaveCount(0);
      expect(await places(page), `${field}, typed in again`).toEqual(before);
    };
    await stands("Email", "casey", () => page.keyboard.press("Enter"));
    await page
      .getByRole("textbox", { name: "Email" })
      .fill("casey@example.com");
    await page.keyboard.press("Enter");
    // Checked as the last digit goes in.
    await stands("6-digit code", "000000", () => undefined);
  });
}
