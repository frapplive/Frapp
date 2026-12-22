import { useState } from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return { ...actual, useChapterAccent: () => null };
});
vi.mock("../../chat/system-avatar", () => ({ systemAvatar: () => 1 }));

import { addChapterDraft } from "@repo/hooks/find-chapter";
import { choiceByHand } from "@repo/hooks/founding";
import { FIND_CHAPTER_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText, textHeadings } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { AddChapter } from "./add-chapter";

const TYPE_ROW = `${FIND_CHAPTER_WORDS.kind}, ${FIND_CHAPTER_WORDS.kindExample}`;
/** A real organization, chapter and school: none may be an example here. */
const REAL_NAMES = ["Phi Gamma Delta", "Tau Nu", "State University"];

/**
 * Add your chapter on the phone (#8311): a chapter the directory doesn't
 * know, typed in four rows. The chapter is made up, as the form's own
 * examples are: Kappa Tau Gamma at Cyprus-Rhodes University.
 */
describe("the phone's Add your chapter", () => {
  let tree: ReactTestRenderer | undefined;
  const press = pressByLabel(() => tree!);
  const onBack = vi.fn();
  const onChoose = vi.fn();
  /** The fields the cursor was put in, in order, by their names. */
  let focused: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    focused = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  /** The page around the form, which holds what is typed in it. */
  function Held({ initialOrg }: { initialOrg: string }) {
    const [draft, setDraft] = useState(() => addChapterDraft(initialOrg, null));
    return (
      <AddChapter
        draft={draft}
        onChange={setDraft}
        onBack={onBack}
        onChoose={onChoose}
      />
    );
  }

  function draw(initialOrg = "Kappa Tau Gamma") {
    act(() => {
      tree = create(
        <FrappUi>
          <Held initialOrg={initialOrg} />
        </FrappUi>,
        {
          // A field's handle, for the rows that hand the cursor on.
          createNodeMock: (element) =>
            (element.type as unknown) === "TextInput"
              ? {
                  focus: () =>
                    focused.push(
                      String(
                        (element.props as { accessibilityLabel?: string })
                          .accessibilityLabel,
                      ),
                    ),
                }
              : null,
        },
      );
    });
    return screenText(tree!);
  }
  const isHost = (node: ReactTestInstance, type: string) =>
    (node.type as unknown) === type;
  const field = (label: string) => {
    const [found] = tree!.root.findAll(
      (node) =>
        isHost(node, "TextInput") && node.props.accessibilityLabel === label,
    );
    if (!found) throw new Error(`No field named ${label}`);
    return found;
  };
  async function type(label: string, value: string) {
    await act(async () => field(label).props.onChangeText(value));
  }
  async function pickType(label: string) {
    await press.press(new RegExp(`^${FIND_CHAPTER_WORDS.kind}, `));
    await press.press(label);
  }
  const next = () => {
    const [button] = press.find(FIND_CHAPTER_WORDS.next);
    if (!button) throw new Error("No Continue");
    return button;
  };
  const scrolls = (node: ReactTestInstance) => {
    for (let at = node.parent; at; at = at.parent) {
      if (isHost(at, "ScrollView")) return true;
    }
    return false;
  };

  it("is four rows in one group: Organization, Chapter, School, Type", () => {
    draw();
    expect(textHeadings(tree!).map((node) => node.props.children)).toEqual([
      FIND_CHAPTER_WORDS.addTitle,
    ]);
    const groups = tree!.root.findAll(
      (node) => isHost(node, "View") && node.props.accessibilityRole === "list",
    );
    expect(groups).toHaveLength(1);
    // Each row's own control, top to bottom: three typed, one picked.
    expect(
      groups[0]!
        .findAll(
          (node) =>
            isHost(node, "TextInput") ||
            (isHost(node, "Pressable") &&
              node.props.accessibilityRole === "button"),
        )
        .map((node) => node.props.accessibilityLabel),
    ).toEqual([
      FIND_CHAPTER_WORDS.org,
      FIND_CHAPTER_WORDS.chapter,
      FIND_CHAPTER_WORDS.school,
      TYPE_ROW,
    ]);
    // Nothing is typed anywhere else on the page.
    expect(
      tree!.root.findAll((node) => isHost(node, "TextInput")),
    ).toHaveLength(3);
  });

  it("shows made-up examples, never a real chapter (\"Default chapter should not be mine or any real one\")", () => {
    const text = draw("");
    expect(field(FIND_CHAPTER_WORDS.org).props.placeholder).toBe(
      FIND_CHAPTER_WORDS.orgExample,
    );
    expect(field(FIND_CHAPTER_WORDS.chapter).props.placeholder).toBe(
      FIND_CHAPTER_WORDS.chapterExample,
    );
    expect(field(FIND_CHAPTER_WORDS.school).props.placeholder).toBe(
      FIND_CHAPTER_WORDS.schoolExample,
    );
    expect(text).toContain(FIND_CHAPTER_WORDS.kindExample);
    // Everything drawn, placeholders and spoken names included.
    const everything = JSON.stringify(tree!.toJSON());
    expect(everything).toContain(FIND_CHAPTER_WORDS.orgExample);
    expect(everything).toContain(FIND_CHAPTER_WORDS.schoolExample);
    for (const real of REAL_NAMES) expect(everything).not.toContain(real);
  });

  it("opens with what was searched for as the organization, the cursor on Chapter", () => {
    draw("Kappa Tau Gamma");
    expect(field(FIND_CHAPTER_WORDS.org).props.value).toBe("Kappa Tau Gamma");
    expect(field(FIND_CHAPTER_WORDS.org).props.autoFocus).toBe(false);
    expect(field(FIND_CHAPTER_WORDS.chapter).props.autoFocus).toBe(true);
    expect(field(FIND_CHAPTER_WORDS.school).props.autoFocus).toBe(false);
  });

  it("opens with the cursor on Organization when nothing was typed", () => {
    draw("");
    expect(field(FIND_CHAPTER_WORDS.org).props.value).toBe("");
    expect(field(FIND_CHAPTER_WORDS.org).props.autoFocus).toBe(true);
    expect(field(FIND_CHAPTER_WORDS.chapter).props.autoFocus).toBe(false);
    expect(field(FIND_CHAPTER_WORDS.school).props.autoFocus).toBe(false);
  });

  it("the keyboard's Next hands the cursor down the rows, and School's key says Done", async () => {
    draw("");
    for (const label of [FIND_CHAPTER_WORDS.org, FIND_CHAPTER_WORDS.chapter]) {
      expect(field(label).props.returnKeyType).toBe("next");
      // The keyboard stays up between rows: nothing jumps as the cursor moves.
      expect(field(label).props.submitBehavior).toBe("submit");
    }
    // The type is picked, not typed, so School is the last typed row: its
    // key reads Done and puts the keyboard away as any last field's does.
    expect(field(FIND_CHAPTER_WORDS.school).props.returnKeyType).toBe("done");
    expect(
      field(FIND_CHAPTER_WORDS.school).props.submitBehavior,
    ).toBeUndefined();
    for (const label of [
      FIND_CHAPTER_WORDS.org,
      FIND_CHAPTER_WORDS.chapter,
      FIND_CHAPTER_WORDS.school,
    ]) {
      expect(field(label).props.autoCapitalize).toBe("words");
    }
    await act(async () =>
      field(FIND_CHAPTER_WORDS.org).props.onSubmitEditing(),
    );
    expect(focused).toEqual([FIND_CHAPTER_WORDS.chapter]);
    await act(async () =>
      field(FIND_CHAPTER_WORDS.chapter).props.onSubmitEditing(),
    );
    expect(focused).toEqual([
      FIND_CHAPTER_WORDS.chapter,
      FIND_CHAPTER_WORDS.school,
    ]);
  });

  it("holds Continue, saying Details needed, until the organization, the school and the type are in", async () => {
    draw("Kappa Tau Gamma");
    const held = () => ({
      disabled: next().props.accessibilityState.disabled,
      why: next().props.accessibilityHint,
    });
    const unmet = { disabled: true, why: FIND_CHAPTER_WORDS.missing };
    expect(held()).toEqual(unmet);
    await press.press(FIND_CHAPTER_WORDS.next);
    expect(onChoose).not.toHaveBeenCalled();

    await type(FIND_CHAPTER_WORDS.school, "Cyprus-Rhodes University");
    // Still no type picked.
    expect(held()).toEqual(unmet);
    await press.press(FIND_CHAPTER_WORDS.next);
    expect(onChoose).not.toHaveBeenCalled();

    await pickType("IFC Fraternity");
    expect(held()).toEqual({ disabled: false, why: undefined });

    // The organization taken out again: held again.
    await type(FIND_CHAPTER_WORDS.org, "");
    expect(held()).toEqual(unmet);
    await press.press(FIND_CHAPTER_WORDS.next);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("holds Continue with only the school missing", async () => {
    draw("Kappa Tau Gamma");
    await pickType("IFC Fraternity");
    expect(next().props.accessibilityHint).toBe(FIND_CHAPTER_WORDS.missing);
    await press.press(FIND_CHAPTER_WORDS.next);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("Continue hands on the chapter as typed, its chapter name optional", async () => {
    draw("Kappa Tau Gamma");
    await type(FIND_CHAPTER_WORDS.school, " Cyprus-Rhodes University ");
    await pickType("IFC Fraternity");
    await press.press(FIND_CHAPTER_WORDS.next);
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenLastCalledWith(
      choiceByHand({
        org: "Kappa Tau Gamma",
        chapter: "",
        school: "Cyprus-Rhodes University",
        archetype: "ifc",
      }),
    );

    await type(FIND_CHAPTER_WORDS.chapter, "Northfield");
    await pickType("Honor Society");
    await press.press(FIND_CHAPTER_WORDS.next);
    const second = choiceByHand({
      org: "Kappa Tau Gamma",
      chapter: "Northfield",
      school: "Cyprus-Rhodes University",
      archetype: "honor",
    });
    expect(onChoose).toHaveBeenLastCalledWith(second);
    expect(second.identity.designation).toBe("Northfield");
    expect(second.archetype).toBe("honor");
    expect(second.directoryId).toBeNull();
  });

  it("says the type picked on its row", async () => {
    draw();
    expect(press.find(TYPE_ROW)).toHaveLength(1);
    await pickType("Honor Society");
    expect(press.find(`${FIND_CHAPTER_WORDS.kind}, Honor Society`)).toHaveLength(
      1,
    );
    expect(press.find(TYPE_ROW)).toHaveLength(0);
  });

  it("keeps Continue at the foot, outside what scrolls", () => {
    draw();
    expect(scrolls(next())).toBe(false);
    expect(scrolls(field(FIND_CHAPTER_WORDS.org))).toBe(true);
  });

  it("Back goes back", async () => {
    draw();
    await press.press(FIND_CHAPTER_WORDS.back);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onChoose).not.toHaveBeenCalled();
  });
});
