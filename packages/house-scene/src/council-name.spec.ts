import { expect, it } from "vitest";
import { councilShortName } from "./council-name";

it.each([
  ["Interfraternity Council", "IFC"],
  ["Northfield Interfraternity Council", "IFC"],
  ["RPI Interfraternity Council", "IFC"],
  ["RPI IFC", "IFC"],
  ["Cyprus-Rhodes IFC", "IFC"],
  ["Panhellenic Council", "PHC"],
  ["College Panhellenic", "PHC"],
  ["RPI Panhellenic", "PHC"],
  ["National Pan-Hellenic Council", "NPHC"],
  ["National Panhellenic Council", "NPHC"],
  ["NPHC", "NPHC"],
  ["Multicultural Greek Council", "MGC"],
  ["Cyprus-Rhodes UGC", "UGC"],
  ["UIFC", "UIFC"],
  // Short enough to be written out.
  ["RPI Council", "RPI Council"],
  ["Greek Life", "Greek Life"],
  ["Council of Independent Societies", "CIS"],
  ["GREEK LIFE COUNCIL", "GLC"],
])("%s goes by %s", (name, short) => {
  expect(councilShortName(name)).toBe(short);
});
