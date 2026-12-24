import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ACCOUNT_DELETED_MESSAGE, TERMS_PROMPT_COPY } from "@repo/validation";

const accept = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  isPending: false,
  isSuccess: false,
}));
vi.mock("./legal-acceptance", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAcceptLegalTerms: () => accept,
}));

import { useTermsStep } from "./use-terms-step";

/** Agreeing to Terms that have changed (#2302). */
const open = () => renderHook(() => useTermsStep()).result;
const agree = (step: ReturnType<typeof open>) =>
  act(async () => step.current.agree());

beforeEach(() => {
  accept.mutateAsync.mockReset().mockResolvedValue(undefined);
  Object.assign(accept, { isPending: false, isSuccess: false });
});

it("agrees", async () => {
  const step = open();
  await agree(step);
  expect(accept.mutateAsync).toHaveBeenCalledTimes(1);
  expect(step.current.failure).toBeNull();
});

it("agrees once: while it is on its way, and until the gate moves them on", async () => {
  for (const busy of ["isPending", "isSuccess"]) {
    Object.assign(accept, { isPending: false, isSuccess: false, [busy]: true });
    const step = open();
    expect(step.current.agreeing).toBe(true);
    await agree(step);
  }
  expect(accept.mutateAsync).not.toHaveBeenCalled();
});

it("says that it couldn't be saved, and lets go of that on the next try", async () => {
  accept.mutateAsync.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const step = open();
  await agree(step);
  expect(step.current.failure).toMatchObject({ retry: true });
  await agree(step);
  expect(accept.mutateAsync).toHaveBeenCalledTimes(2);
  expect(step.current.failure).toBeNull();
});

it("tells an account that was deleted elsewhere what to do, with nothing to try", async () => {
  accept.mutateAsync.mockRejectedValueOnce(
    Object.assign(new Error(ACCOUNT_DELETED_MESSAGE), { statusCode: 410 }),
  );
  const step = open();
  await agree(step);
  expect(step.current.failure).toMatchObject({
    line: TERMS_PROMPT_COPY.deleted,
    retry: false,
  });
});
