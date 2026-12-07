import { describe, expect, it, vi } from "vitest";
import { findEventChapter } from "./event-other-chapter";

type GetArgs = {
  params: { path: { id: string } };
  headers: Record<string, string>;
};

/** A client whose `GET /v1/events/{id}` answers per chapter header. */
function clientAnswering(answers: Record<string, number>) {
  const GET = vi.fn(async (_path: string, init: GetArgs) => {
    const status = answers[init.headers["x-chapter-id"]] ?? 404;
    return status === 200
      ? { data: { id: init.params.path.id }, error: undefined }
      : { data: undefined, error: { status } };
  });
  return {
    GET,
    client: { GET } as unknown as Parameters<typeof findEventChapter>[0],
  };
}

const A = { id: "chapter-a", name: "Alpha" };
const B = { id: "chapter-b", name: "Beta" };
const C = { id: "chapter-c", name: "Gamma" };

describe("findEventChapter (#4767)", () => {
  it("asks each chapter by its own header and returns the one that has it", async () => {
    const { client, GET } = clientAnswering({ "chapter-b": 200 });

    await expect(findEventChapter(client, "event-1", [A, B, C])).resolves.toBe(
      B,
    );

    expect(
      GET.mock.calls.map(([, init]) => init.headers["x-chapter-id"]),
    ).toEqual(["chapter-a", "chapter-b", "chapter-c"]);
    expect(GET.mock.calls[0]?.[1].params.path.id).toBe("event-1");
  });

  it("moves past a 403 as it does a 404, and says null when no chapter has it", async () => {
    const { client } = clientAnswering({ "chapter-a": 403 });

    await expect(
      findEventChapter(client, "event-1", [A, B]),
    ).resolves.toBeNull();
  });

  it("takes the first chapter in order when two answer", async () => {
    const { client } = clientAnswering({ "chapter-b": 200, "chapter-c": 200 });

    await expect(findEventChapter(client, "event-1", [A, B, C])).resolves.toBe(
      B,
    );
  });

  it("finds the chapter even when another failed", async () => {
    const { client } = clientAnswering({ "chapter-a": 503, "chapter-b": 200 });

    await expect(findEventChapter(client, "event-1", [A, B])).resolves.toBe(B);
  });

  it("throws any other failure, so the screen can offer a retry", async () => {
    const { client } = clientAnswering({ "chapter-a": 503 });

    await expect(findEventChapter(client, "event-1", [A, B])).rejects.toEqual({
      status: 503,
    });
  });
});
