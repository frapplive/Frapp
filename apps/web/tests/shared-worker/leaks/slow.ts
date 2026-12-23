import { stat } from "node:fs/promises";
import { vi } from "vitest";

// Still loading when the file that asked for it ends. Not a timer, because that
// file leaves fake ones on.
for (let i = 0; i < 300; i++) await stat(".");
Object.assign(process, { slow: "loaded" });
// Nothing is imported after this, so it waits for the next file's first import.
vi.doMock("./counter", () => ({ call: () => "mocked" }));
