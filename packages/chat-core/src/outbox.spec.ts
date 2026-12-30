import { afterEach, describe, expect, it, vi } from "vitest";
import type { OutboxRow } from "./adapters";
import {
  closeOutboxesForTests,
  createOutbox,
  openOutbox,
  outboxOfNobody,
} from "./outbox";
import { deviceDisk } from "./test/device-disk";

const hi = { clientId: "a", channelId: "c1", body: "hi" };
const saved = (row: Partial<OutboxRow> = {}): OutboxRow => ({
  ...hi,
  attempts: 0,
  status: "queued",
  queuedAt: 1,
  ...row,
});
const ids = (rows: OutboxRow[]) => rows.map((row) => row.clientId);

/** An outbox on a device that is already full, over what it saved before. */
function onFullDevice(...rows: OutboxRow[]) {
  const { disk, saved, device } = deviceDisk(...rows);
  device.full = true;
  const onUnsaved = vi.fn();
  const outbox = createOutbox(disk, { now: () => 5, onUnsaved });
  /** The outbox after the app has closed and opened again. */
  const reopened = () => createOutbox(disk);
  return { outbox, onUnsaved, device, disk, saved, reopened };
}

describe("an outbox on a full device", () => {
  it("holds a message with no copy on the device, and says so", async () => {
    const { outbox, saved } = onFullDevice();
    const row = await outbox.enqueue(hi);

    expect(row).toMatchObject({ ...hi, status: "queued", queuedAt: 5 });
    expect(row.saveError).toEqual(new Error("No space left on device"));
    expect(await outbox.listQueued()).toMatchObject([hi]);
    expect(await outbox.get("a")).not.toHaveProperty("saveError");
    expect(saved.size).toBe(0);
  });

  it("takes that message through a failure, a retry and a discard", async () => {
    const { outbox } = onFullDevice();
    await outbox.enqueue(hi);

    await outbox.markFailed("a", "boom", { final: true });
    expect(await outbox.listQueued()).toEqual([]);
    expect(await outbox.listForChannel("c1")).toMatchObject([
      { status: "failed", attempts: 1, lastError: "boom", final: true },
    ]);

    await outbox.requeue("a");
    await outbox.bumpAttempt("a", "again");
    const [row] = await outbox.listQueued();
    expect(row).toMatchObject({ attempts: 2, lastError: "again" });
    expect(row?.final).toBeUndefined();

    await outbox.dequeue("a");
    expect(await outbox.listForChannel("c1")).toEqual([]);
    expect(await outbox.get("a")).toBeUndefined();
  });

  // iOS may still save what it refused (`OutboxDisk.remove`).
  it("asks the device to remove a message it wouldn't save", async () => {
    const { outbox, disk, onUnsaved } = onFullDevice();
    const remove = vi.spyOn(disk, "remove");
    await outbox.enqueue(hi);
    await outbox.dequeue("a");

    expect(remove).toHaveBeenCalledWith("a");
    expect(onUnsaved.mock.calls).toEqual([["new"]]);
  });

  it("still lists what it holds when the device can't be read", async () => {
    const { outbox, device } = onFullDevice(saved({ clientId: "b" }));
    await outbox.enqueue(hi);
    device.unreadable = true;

    expect(ids(await outbox.listQueued())).toEqual(["a"]);
    expect(ids(await outbox.listForChannel("c1"))).toEqual(["a"]);
  });

  it("doesn't call a message unsaved while the device has an older copy", async () => {
    const { outbox, reopened } = onFullDevice(saved());
    await outbox.markFailed("a", "boom");
    const again = await outbox.enqueue({ ...hi, attempts: 1, queuedAt: 1 });

    expect(again.saveError).toBeUndefined();
    expect(await reopened().listQueued()).toMatchObject([{ attempts: 0 }]);
  });

  it("calls it unsaved when nobody can tell whether there is a copy", async () => {
    const { outbox, device } = onFullDevice(saved());
    device.unreadable = true;

    expect((await outbox.enqueue(hi)).saveError).toBeDefined();
  });

  it("answers with what it holds, over the older copy, in the order written", async () => {
    const { outbox } = onFullDevice(
      saved({ clientId: "a", queuedAt: 1 }),
      saved({ clientId: "b", queuedAt: 9 }),
    );
    await outbox.enqueue({ ...hi, clientId: "new" });
    await outbox.markFailed("a", "boom");

    expect(ids(await outbox.listQueued())).toEqual(["new", "b"]);
    expect(await outbox.listForChannel("c1")).toMatchObject([
      { clientId: "a", status: "failed" },
      { clientId: "new" },
      { clientId: "b" },
    ]);
    expect(await outbox.listForChannel("c2")).toEqual([]);
  });

  it("says a message it can't remove is still there, and shows it no more", async () => {
    const { outbox, reopened } = onFullDevice(saved());

    await expect(outbox.dequeue("a")).rejects.toThrow("No space left");
    expect(await outbox.listQueued()).toEqual([]);
    expect(await outbox.get("a")).toBeUndefined();
    await outbox.requeue("a");
    expect(await outbox.listQueued()).toEqual([]);
    // The one thing a full device can't do: once the app closes, it is back.
    expect(await reopened().listQueued()).toHaveLength(1);
  });

  it("saves what it holds at the next use once there is room", async () => {
    const { outbox, device, reopened } = onFullDevice(
      saved({ clientId: "gone" }),
      saved({ clientId: "b" }),
    );
    await outbox.enqueue({ ...hi, clientId: "new" });
    await outbox.markFailed("b", "boom");
    await outbox.dequeue("gone").catch(() => undefined);
    device.full = false;
    await outbox.listQueued();

    expect(await reopened().listForChannel("c1")).toMatchObject([
      { clientId: "b", status: "failed" },
      { clientId: "new", status: "queued" },
    ]);

    // And it goes by the device from then on, not by what it held.
    await outbox.dequeue("new");
    expect(ids(await outbox.listForChannel("c1"))).toEqual(["b"]);
    expect(ids(await reopened().listForChannel("c1"))).toEqual(["b"]);
  });

  it("tells of each message once, however often it tries again", async () => {
    const { outbox, onUnsaved } = onFullDevice(
      saved({ clientId: "b" }),
      saved({ clientId: "c" }),
    );
    await outbox.enqueue(hi);
    await outbox.markFailed("a", "boom");
    await outbox.dequeue("a");
    await outbox.bumpAttempt("b", "boom");
    await outbox.bumpAttempt("b", "boom");
    await outbox.dequeue("c").catch(() => undefined);
    await outbox.dequeue("c").catch(() => undefined);

    expect(onUnsaved.mock.calls).toEqual([["new"], ["update"], ["removal"]]);
  });
});

describe("an outbox", () => {
  it("leaves alone a message it can't read", async () => {
    const { disk, device, saved: onDisk } = deviceDisk(saved());
    device.unreadable = true;
    const outbox = createOutbox(disk);
    await outbox.markFailed("a", "boom");
    await outbox.bumpAttempt("nobody", "boom");

    expect([...onDisk.values()]).toEqual([saved()]);
  });

  it("does one thing after another, and goes on after one fails", async () => {
    const { disk, device } = deviceDisk();
    const outbox = createOutbox(disk);
    await outbox.enqueue(hi);
    device.unreadable = true;
    const failed = outbox.get("a");
    const bumps = [1, 2, 3].map(() => outbox.bumpAttempt("a", "boom"));
    await expect(failed).rejects.toThrow("Can't be read");
    await Promise.all(bumps);
    device.unreadable = false;
    await Promise.all([1, 2, 3].map(() => outbox.bumpAttempt("a", "boom")));

    expect(await outbox.get("a")).toMatchObject({ attempts: 3 });
  });
});

describe("outboxOfNobody", () => {
  it("refuses a message, and has nothing to do or to say", async () => {
    const outbox = outboxOfNobody(() => new Error("Signed out"));

    await expect(outbox.enqueue(hi)).rejects.toThrow("Signed out");
    await outbox.dequeue("a");
    expect(await outbox.get("a")).toBeUndefined();
    expect(await outbox.listQueued()).toEqual([]);
    expect(await outbox.listForChannel("c1")).toEqual([]);
  });
});

describe("openOutbox", () => {
  afterEach(closeOutboxesForTests);

  it("opens one outbox for each key", () => {
    const open = (key: string) =>
      openOutbox(key, () => createOutbox(deviceDisk().disk));
    const first = open("alice");

    expect(open("alice")).toBe(first);
    expect(open("bob")).not.toBe(first);
  });
});
