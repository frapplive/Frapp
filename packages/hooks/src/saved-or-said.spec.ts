import { describe, expect, it } from "vitest";
import { savedOrSaid } from "./saved-or-said";

describe("savedOrSaid", () => {
  it("is true once the save lands", async () => {
    await expect(savedOrSaid(async () => ({ id: "x" }))).resolves.toBe(true);
  });

  it("is what failed, then why, for a save that doesn't", async () => {
    const refused = async () => {
      throw { statusCode: 403, message: "Forbidden" };
    };
    await expect(savedOrSaid(refused, "Couldn't rename Rec")).resolves.toBe(
      "Couldn't rename Rec. Your role can't do this.",
    );
    await expect(savedOrSaid(refused)).resolves.toBe(
      "Couldn't save. Your role can't do this.",
    );
  });
});
