import { describe, expect, it } from "vitest";
import type { MentionChipTest, MentionRoleChip } from "@repo/validation";
import { remarkMentionChips } from "./markdown-mentions";

/**
 * A role picked by its saved id (#7614): the chip draws the role's name
 * now, whole, and carries its colour and a mark that it names a role, for
 * each app to paint. A token that isn't a picked role chips as it is.
 */
type Node = {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hProperties?: Record<string, string> };
};

function paragraph(value: string): Node {
  return {
    type: "root",
    children: [{ type: "paragraph", children: [{ type: "text", value }] }],
  };
}

function chipsWith(
  names: string[],
  roles: [string, MentionRoleChip][],
): MentionChipTest {
  return Object.assign(() => true, { names, roles: new Map(roles) });
}

function chipsIn(tree: Node): Node[] {
  return (tree.children?.[0]?.children ?? []).filter(
    (node) => node.type === "mentionChip",
  );
}

describe("remarkMentionChips with role picks (#7614)", () => {
  it("draws a picked role by its name now, with its colour", () => {
    const content = "@Old Board dues are in";
    const tree = paragraph(content);
    remarkMentionChips({
      content,
      chips: chipsWith(
        ["Old Board"],
        [["oldboard", { name: "Treasurer", color: "#8FA8FF" }]],
      ),
    })(tree as never);
    const [chip] = chipsIn(tree);
    expect(chip?.children?.[0]?.value).toBe("@Treasurer");
    expect(chip?.data?.hProperties).toMatchObject({
      "data-role": "true",
      "data-role-color": "#8FA8FF",
    });
  });

  it("marks a role with no colour as a role, uncoloured", () => {
    const content = "@Cabinet meets at 8";
    const tree = paragraph(content);
    remarkMentionChips({
      content,
      chips: chipsWith([], [["cabinet", { name: "Cabinet", color: null }]]),
    })(tree as never);
    const [chip] = chipsIn(tree);
    expect(chip?.children?.[0]?.value).toBe("@Cabinet");
    expect(chip?.data?.hProperties?.["data-role"]).toBe("true");
    expect(chip?.data?.hProperties).not.toHaveProperty("data-role-color");
  });

  it("chips any other token as it is written", () => {
    const content = "@maya can you drive";
    const tree = paragraph(content);
    remarkMentionChips({ content, chips: chipsWith([], []) })(tree as never);
    const [chip] = chipsIn(tree);
    expect(chip?.children?.[0]?.value).toBe("@maya");
    expect(chip?.data?.hProperties).not.toHaveProperty("data-role");
  });
});
