import { act } from "react";
import { it } from "vitest";

it("never finishes its act()", async () => {
  await act(() => new Promise(() => {}));
}, 50);
