import { FRAPP_HOUSE, type HouseCommand } from "@repo/house-scene/view";
import { describe, expect, it } from "vitest";
import { houseScript, readHouseEvent } from "./house-page";

describe("the house's page", () => {
  it("is handed any name a chapter can type", () => {
    const told: HouseCommand[] = [];
    const page = {
      house: (...commands: HouseCommand[]) => told.push(...commands),
    };
    const view = { ...FRAPP_HOUSE, name: `"Kappa" \\ \u2028 </script> ’` };
    new Function("window", houseScript([{ type: "view", view }]))(page);
    expect(told).toEqual([{ type: "view", view }]);
  });

  it("is not told anything before it can hear", () => {
    expect(() =>
      new Function("window", houseScript([{ type: "finish" }]))({}),
    ).not.toThrow();
  });

  it("is read only for what it sends", () => {
    expect(readHouseEvent('{"type":"drawn"}')).toEqual({ type: "drawn" });
    expect(readHouseEvent('{"type":"alert"}')).toBeNull();
    expect(readHouseEvent("null")).toBeNull();
    expect(readHouseEvent("not json")).toBeNull();
  });
});
