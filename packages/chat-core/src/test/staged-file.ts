import { vi } from "vitest";
import type { NetworkState, OutboxAttachment } from "../adapters";
import type { StagedUploadResult } from "../staged-uploads";

/** Spec-only files and connection for what goes through `stagedUploads`. */

export const claim = (name: string): OutboxAttachment => ({
  storagePath: name,
  filename: name,
  contentType: "image/jpeg",
  byteSize: 1,
});
export const attached = (name: string): StagedUploadResult => ({
  status: "attached",
  attachment: claim(name),
});
export const refused = (
  reason: string,
  retryable = false,
): StagedUploadResult => ({ status: "refused", reason, retryable });

/** Lets every promise already settled be heard. */
export const heard = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Runs what fails on a device that stays online, past its wait to hear that
 * the device went offline.
 */
export async function failingOnline<T>(run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  try {
    const ended = run();
    await vi.advanceTimersByTimeAsync(10_000);
    return await ended;
  } finally {
    vi.useRealTimers();
  }
}

/** A file whose upload the test settles by hand. */
export function file<Own extends object = { name: string; poster?: string }>(
  name: string,
) {
  type Upload = (
    onProgress: (sent: number) => void,
    signal: AbortSignal,
    draw: (now: Partial<Own>) => void,
  ) => Promise<StagedUploadResult>;
  const runs: {
    given: Parameters<Upload>;
    settle: (result: StagedUploadResult) => void;
  }[] = [];
  const cancel = vi.fn();
  const upload = vi.fn<Upload>(
    (...given) =>
      new Promise((resolve) => runs.push({ given, settle: resolve })),
  );
  return {
    picked: { name, upload, cancel },
    upload,
    cancel,
    run: (index = 0) => runs[index]!,
    /** Ends its latest run, or the one named. */
    settle: async (
      result: StagedUploadResult,
      index: number = runs.length - 1,
    ) => {
      runs[index]!.settle(result);
      await heard();
    },
  };
}

/** A connection the test turns on and off. */
export function network(online = true) {
  const listeners = new Set<(online: boolean) => void>();
  const net: NetworkState = {
    isOffline: () => !online,
    subscribe: (hear) => {
      listeners.add(hear);
      return () => void listeners.delete(hear);
    },
  };
  return {
    net,
    listeners,
    go: async (next: boolean) => {
      online = next;
      for (const hear of [...listeners]) hear(next);
      await heard();
    },
  };
}
