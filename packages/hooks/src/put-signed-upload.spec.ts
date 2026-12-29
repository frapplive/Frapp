import { afterEach, describe, expect, it, vi } from "vitest";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { setRecorder } from "@repo/observability/identified-posthog";
import {
  putSignedUpload,
  SignedUploadError,
  SignedUploadTimeoutError,
  signedUploadTimeoutMs,
  UPLOAD_REJECTED_COPY,
  UPLOAD_TIMED_OUT_COPY,
} from "./put-signed-upload";
import { canTryAgain, errorCopy } from "./error-copy";

const SIGNED_URL = "https://storage.example/object/upload/sign/doc.pdf?token=t";

function stubFetch(response: { ok: boolean; status: number }) {
  const fetchMock = vi.fn(async () => response as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** A fetch that never answers until its signal aborts, as a dead network. */
function stubHangingFetch() {
  const fetchMock = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError")),
        );
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("putSignedUpload", () => {
  it("PUTs the body with the caller's content type, not the file's own", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200 });
    // An empty `type` is what a browser reports for a legacy .doc; the bucket
    // allowlist rejects it, so the resolved type must win.
    const file = new File(["bytes"], "minutes.doc", { type: "" });

    await putSignedUpload({
      signedUrl: SIGNED_URL,
      body: file,
      contentType: "application/msword",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(SIGNED_URL, {
      method: "PUT",
      body: file,
      headers: { "content-type": "application/msword" },
      signal: expect.any(AbortSignal),
    });
  });

  it("says that the file is going up, and how that ended", async () => {
    const ended = vi.fn();
    setRecorder({ upload: () => ended } as never);
    stubFetch({ ok: true, status: 200 });
    await putSignedUpload({
      signedUrl: SIGNED_URL,
      body: new File(["x"], "a.jpg"),
      contentType: "image/jpeg",
    });
    setRecorder(null);
    expect(ended.mock.calls).toEqual([[{ outcome: "ok" }]]);
  });

  it("sends x-upsert only when asked", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200 });
    const file = new File(["bytes"], "proof.pdf", { type: "application/pdf" });

    await putSignedUpload({
      signedUrl: SIGNED_URL,
      body: file,
      contentType: "application/pdf",
      upsert: true,
    });

    expect(fetchMock).toHaveBeenCalledWith(SIGNED_URL, {
      method: "PUT",
      body: file,
      headers: { "content-type": "application/pdf", "x-upsert": "true" },
      signal: expect.any(AbortSignal),
    });
  });

  it("throws a SignedUploadError carrying the status on a non-2xx", async () => {
    stubFetch({ ok: false, status: 413 });

    const attempt = putSignedUpload({
      signedUrl: SIGNED_URL,
      body: new Blob(["bytes"]),
      contentType: "application/pdf",
    });

    await expect(attempt).rejects.toBeInstanceOf(SignedUploadError);
    await expect(attempt).rejects.toMatchObject({
      status: 413,
      message: UPLOAD_REJECTED_COPY,
    });
  });

  it.each([
    ["the status named in the body", '{"statusCode":"415"}', 415],
    ["its own status for a lapsed link", '{"statusCode":"400"}', 400],
    ["its own status for a body that isn't Storage's", "<html>", 400],
  ])("reads Storage's HTTP 400 as %s (#8544)", async (_, body, status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 400 })),
    );
    await expect(
      putSignedUpload({
        signedUrl: SIGNED_URL,
        body: new Blob(["bytes"]),
        contentType: "image/png",
      }),
    ).rejects.toMatchObject({ status });
  });

  it("uses the caller's wording for the rejection, since members read it", async () => {
    stubFetch({ ok: false, status: 400 });

    await expect(
      putSignedUpload({
        signedUrl: SIGNED_URL,
        body: new Blob(["bytes"]),
        contentType: "image/png",
        describeRejection: (status) => `Storage rejected upload (${status}).`,
      }),
    ).rejects.toMatchObject({
      status: 400,
      message: "Storage rejected upload (400).",
    });
  });

  it("lets a network failure through as fetch's own error", async () => {
    const offline = new TypeError("Failed to fetch");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw offline;
      }),
    );

    await expect(
      putSignedUpload({
        signedUrl: SIGNED_URL,
        body: new Blob(["bytes"]),
        contentType: "image/png",
      }),
    ).rejects.toBe(offline);
  });

  it("gives up on a PUT that never answers, by the file's size, with words for members", async () => {
    vi.useFakeTimers();
    const fetchMock = stubHangingFetch();
    const body = new Blob([new Uint8Array(64_000)]);
    const limit = signedUploadTimeoutMs(body.size);
    expect(limit).toBe(62_000);

    const attempt = putSignedUpload({
      signedUrl: SIGNED_URL,
      body,
      contentType: "application/pdf",
    });
    const settled = vi.fn();
    attempt.then(settled, settled);

    await vi.advanceTimersByTimeAsync(limit - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(attempt).rejects.toBeInstanceOf(SignedUploadTimeoutError);
    // Shaped like the API client's timeout, so the query error reporter files
    // it as a network failure, not a code bug.
    await expect(attempt).rejects.toMatchObject({
      name: "TypeError",
      message: "Network request timed out",
    });
    const init = fetchMock.mock.calls[0]![1];
    expect(init.signal?.aborted).toBe(true);
    const error = await attempt.catch((e: unknown) => e);
    expect(errorCopy(error, "Couldn't upload.")).toBe(UPLOAD_TIMED_OUT_COPY);
    // A PUT that got no answer may go through when sent again.
    expect(canTryAgain(error)).toBe(true);
  });

  it("gives uploads that share the link a longer allowance for their bytes", () => {
    expect(signedUploadTimeoutMs(64_000, 6)).toBe(60_000 + 2 * 1_000 * 6);
    expect(signedUploadTimeoutMs(64_000, 0)).toBe(
      signedUploadTimeoutMs(64_000),
    );
  });

  it("takes the caller's limit over the default", async () => {
    vi.useFakeTimers();
    stubHangingFetch();

    const attempt = putSignedUpload({
      signedUrl: SIGNED_URL,
      body: new Blob(["bytes"]),
      contentType: "image/png",
      timeoutMs: 5_000,
    });
    const assertion = expect(attempt).rejects.toMatchObject({ afterMs: 5_000 });
    await vi.advanceTimersByTimeAsync(5_000);
    await assertion;
  });

  it("stops on the caller's abort with the caller's reason, not as a timeout", async () => {
    stubHangingFetch();
    const caller = new AbortController();

    const attempt = putSignedUpload({
      signedUrl: SIGNED_URL,
      body: new Blob(["bytes"]),
      contentType: "image/png",
      signal: caller.signal,
    });
    caller.abort();

    await expect(attempt).rejects.toMatchObject({ name: "AbortError" });
    await expect(attempt).rejects.not.toBeInstanceOf(SignedUploadTimeoutError);
  });

  it("sends nothing when the caller has already given up", async () => {
    const fetchMock = stubFetch({ ok: true, status: 200 });
    const caller = new AbortController();
    caller.abort();

    await expect(
      putSignedUpload({
        signedUrl: SIGNED_URL,
        body: new Blob(["bytes"]),
        contentType: "image/png",
        signal: caller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

/** An `XMLHttpRequest` the test drives: its upload events, then its answer. */
class FakeRequest {
  static last: FakeRequest | null = null;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  timeout = 0;
  status = 0;
  sent: unknown = null;
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = {
    onprogress: null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeRequest.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.sent = body;
  }
  abort() {
    this.onabort?.();
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({
      lengthComputable: true,
      loaded,
      total,
    } as ProgressEvent);
  }
  answer(status: number) {
    this.status = status;
    this.onload?.();
  }
}

describe("putSignedUpload with progress (#8179)", () => {
  const put = (onProgress: (sent: number) => void, signal?: AbortSignal) => {
    vi.stubGlobal("XMLHttpRequest", FakeRequest);
    const fetchMock = stubFetch({ ok: true, status: 200 });
    const attempt = putSignedUpload({
      signedUrl: SIGNED_URL,
      body: new Blob(["bytes"]),
      contentType: "image/jpeg",
      onProgress,
      signal,
    });
    return { attempt, fetchMock, request: FakeRequest.last! };
  };

  it("PUTs by XMLHttpRequest and says how far it has got", async () => {
    const seen: number[] = [];
    const { attempt, fetchMock, request } = put((sent) => seen.push(sent));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(request.method).toBe("PUT");
    expect(request.headers["content-type"]).toBe("image/jpeg");
    expect(request.timeout).toBe(signedUploadTimeoutMs(5));
    request.progress(2, 5);
    request.answer(200);
    await expect(attempt).resolves.toBeUndefined();
    expect(seen).toEqual([0.4, 1]);
  });

  it("answers a refusal, a dead network and a time-out as the fetch does", async () => {
    const refused = put(() => undefined);
    refused.request.answer(413);
    await expect(refused.attempt).rejects.toBeInstanceOf(SignedUploadError);

    const dead = put(() => undefined);
    dead.request.onerror?.();
    await expect(dead.attempt).rejects.toBeInstanceOf(TypeError);

    const slow = put(() => undefined);
    slow.request.ontimeout?.();
    await expect(slow.attempt).rejects.toBeInstanceOf(SignedUploadTimeoutError);
  });

  it("stops when the caller gives up", async () => {
    const caller = new AbortController();
    const { attempt } = put(() => undefined, caller.signal);
    caller.abort();
    await expect(attempt).rejects.toMatchObject({ name: "AbortError" });
  });
});

it("counts as unsaved work only while the file is on its way", async () => {
  let answer: (value: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise<Response>((done) => (answer = done))),
  );
  const put = putSignedUpload({
    signedUrl: SIGNED_URL,
    body: new Blob(["a"]),
    contentType: "text/plain",
  });
  expect(hasUnsavedWork()).toBe(true);
  answer({ ok: false, status: 500, text: async () => "" } as Response);
  await expect(put).rejects.toThrow();
  expect(hasUnsavedWork()).toBe(false);
});
