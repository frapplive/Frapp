import { describe, expect, it } from "vitest";
import { savedOrSaid } from "./saved-or-said";

describe("savedOrSaid", () => {
  it("is true once the save lands", async () => {
    await expect(savedOrSaid(async () => ({ id: "x" }))).resolves.toBe(true);
  });

  it("is what failed, then why, for a save that doesn't", async () => {
    const refused = async () => {
      throw { statusCode: 400, message: "That name is taken." };
    };
    await expect(savedOrSaid(refused, "Couldn't rename Rec")).resolves.toMatch(
      /^Couldn't rename Rec/,
    );
    await expect(savedOrSaid(refused)).resolves.toMatch(/^Couldn't save\./);
  });
});
