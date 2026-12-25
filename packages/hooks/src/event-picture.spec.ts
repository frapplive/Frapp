import { describe, expect, it } from "vitest";
import { eventPicture } from "./event-picture";

describe("eventPicture", () => {
  it.each([
    ["Chapter meeting", "gavel"],
    ["Exec board meeting", "board"],
    ["New member meeting", "compass"],
    ["Recruitment info night", "door"],
    ["Study hall", "lamp"],
    ["Intramural championship", "trophy"],
    ["Philanthropy 5K setup", "sneaker"],
    ["Highway cleanup", "sneaker"],
    ["Service hours at the food bank", "sneaker"],
    ["Alumni networking night", "mugs"],
    ["Brotherhood night", "mugs"],
    ["Composite photos", "frame"],
    ["Founders’ Day", "star"],
  ])("draws %s with the %s", (name, picture) => {
    expect(eventPicture({ name })).toBe(picture);
  });

  it("asks the type only when the name says nothing", () => {
    expect(eventPicture({ name: "Bowling", typeName: "Social" })).toBe("mugs");
    expect(eventPicture({ name: "Study hall", typeName: "Social" })).toBe(
      "lamp",
    );
  });

  it("puts nothing cheerful on a quiet day, nor on a service that is not ours", () => {
    for (const name of [
      "Memorial service",
      "Candlelight vigil",
      "Funeral reception",
      "Sunday service",
    ])
      expect(eventPicture({ name }), name).toBe("star");
    expect(eventPicture({ name: "Memorial Day barbecue" })).toBe("mugs");
    expect(eventPicture({ name: "Food bank", typeName: "Service" })).toBe(
      "sneaker",
    );
  });

  it("finds whole words, not letters inside one", () => {
    expect(eventPicture({ name: "Partying shot" })).toBe("star");
    expect(eventPicture({ name: "Brunei trip" })).toBe("star");
  });

  it("gives a council's event the council's house", () => {
    expect(eventPicture({ name: "Presidents’ meeting", council: true })).toBe(
      "columns",
    );
  });
});
