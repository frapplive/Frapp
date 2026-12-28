import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { noteBarLook } from "./note-bar.look";
import { NoteBar as PhoneBar } from "./note-bar.phone";
import { noteBarStates } from "./note-bar.states";
import { NoteBar as WebBar } from "./note-bar.web";

vi.mock("next/link", () => ({ default: "a" }));

describe.each(Object.entries(noteBarStates))("%s", (_, state) => {
  it("looks alike on both, but for the box web's stands in", () => {
    const { onWeb, onPhone } = drawnAlike(
      noteBarLook,
      draw(WebBar, state),
      draw(PhoneBar, state),
    );
    const [frame, ...web] = onWeb;
    const [plain, ...phone] = onPhone;
    const [box, bar] = [frame?.[1], plain?.[1]];
    expect(box).toMatchObject(bar as object);
    expect(box).toHaveProperty("backgroundColor");
    expect(bar).not.toHaveProperty("backgroundColor");
    expect(web).toEqual(phone);
  });
});
