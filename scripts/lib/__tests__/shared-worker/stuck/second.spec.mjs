import { act } from "react";

it("never finishes its act()", async () => {
  await act(() => new Promise(() => {}));
}, 50);
