import { describe, expect, it } from "vitest";
import {
  councilDraftProblem,
  councilNameValue,
  type CouncilDraft,
} from "./council-start";

/** Start a council's two rules (#5933), shared by today's page and the new tree's (#7695). */
const RPI = {
  id: "school-rpi",
  name: "Rensselaer Polytechnic Institute",
  short_name: "RPI",
};

const DRAFT: CouncilDraft = {
  schoolId: RPI.id,
  type: "ifc",
  name: null,
  titleKey: "president",
  customTitle: "",
  accepted: true,
};

describe("the council name", () => {
  it("offers the type's default at the school until the founder types one", () => {
    expect(councilNameValue(DRAFT, RPI)).toBe("RPI IFC");
    expect(councilNameValue({ ...DRAFT, type: "panhellenic" }, RPI)).toBe(
      "RPI Panhellenic",
    );
    expect(councilNameValue({ ...DRAFT, name: "" }, RPI)).toBe("");
    expect(councilNameValue({ ...DRAFT, type: null }, RPI)).toBe("");
  });
});

describe("councilDraftProblem", () => {
  it("names the first thing missing, in the form's order", () => {
    expect(councilDraftProblem({ ...DRAFT, type: null }, "x")?.field).toBe(
      "type",
    );
    expect(councilDraftProblem(DRAFT, "  ")?.field).toBe("name");
    expect(councilDraftProblem({ ...DRAFT, titleKey: null }, "x")?.field).toBe(
      "title",
    );
    expect(
      councilDraftProblem({ ...DRAFT, titleKey: "custom" }, "x")?.field,
    ).toBe("customTitle");
    expect(councilDraftProblem({ ...DRAFT, accepted: false }, "x")?.field).toBe(
      "terms",
    );
    expect(councilDraftProblem(DRAFT, "RPI IFC")).toBeNull();
  });
});
