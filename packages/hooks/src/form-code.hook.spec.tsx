import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { drawQr } from "@repo/formatting/qr";
import { interestFormUrl, useFormCode } from "./form-code";
import { createHookWrapper } from "./test-utils";

const PATH = "/f/k3mz8qpt2a?src=quad-table";

const draw = (chapter: object) => {
  const client = { GET: vi.fn().mockResolvedValue({ data: chapter }) };
  return renderHook(
    () =>
      useFormCode({
        origin: "https://app.frapp.test/",
        path: PATH,
        name: "Quad table",
      }),
    { wrapper: createHookWrapper({ client, chapterId: "chapter-1" }) },
  ).result;
};

describe("a form's code", () => {
  it("carries the place it is for, and shows the link without it", () => {
    const code = draw({}).current;
    expect(code.url).toBe(`https://app.frapp.test${PATH}`);
    expect(code.link).toBe("app.frapp.test/f/k3mz8qpt2a");
    expect(code.label).toBe("QR code for Quad table");
    expect(code.drawing).toEqual(drawQr(code.url, { mark: true }));
  });

  it("says whose form it is once the chapter is read", async () => {
    const code = draw({
      name: "Theta Delta",
      logo_url: "https://files.test/crest.png",
      org_archetype: "ifc",
    });
    await waitFor(() => expect(code.current.chapter.name).toBe("Theta Delta"));
    expect(code.current.chapter.logoUrl).toBe("https://files.test/crest.png");
    expect(code.current.line).toBe("Scan to sign up for rush");
  });

  it("joins an origin and a path with one slash", () => {
    expect(interestFormUrl("https://a.test", "/f/x")).toBe(
      "https://a.test/f/x",
    );
    expect(interestFormUrl("https://a.test/", "/f/x")).toBe(
      "https://a.test/f/x",
    );
  });
});
