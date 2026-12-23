import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A phone: a keychain that outlives the app, and an app that can be killed.
 * A killed app's calls never land and never answer, as on a real one.
 */
const phone = vi.hoisted(() => ({
  keychain: new Map<string, string>(),
  /**
   * The entries that answer on a locked phone. An entry gets this when it is
   * added, and writing over it changes nothing: `SecItemUpdate` in
   * expo-secure-store's `SecureStoreModule.swift`.
   */
  openWhileLocked: new Set<string>(),
  /** The app now running. Bumped by `launch`, so a dead app stays dead. */
  app: 0,
  calls: 0,
  /** The app dies as it makes this call. */
  dieAtCall: Number.POSITIVE_INFINITY,
  locked: false,
  /** The phone locks as the app makes this call. */
  lockAtCall: Number.POSITIVE_INFINITY,
  /**
   * What deleting an entry does on a phone locked to it. iOS doesn't say, and
   * the native module ignores the answer.
   */
  deletesWhileLocked: false,
  /** An entry whose reads fail until something writes over it. */
  damaged: null as string | null,
  /** An entry the keychain says it wrote, and didn't. */
  dropped: null as string | null,
  /** The next read never comes back. */
  hangNextRead: false,
  /** How long one call takes, when a test cares. */
  delay: null as null | (() => number),
  appState: "active",
  listeners: new Set<(state: string) => void>(),
}));

/** The keychain as one launch of the app sees it: `app` is that launch. */
function keychainFor(app: number) {
  const call = async <T>(run: () => T): Promise<T> => {
    if (app !== phone.app) return new Promise<T>(() => {});
    phone.calls += 1;
    if (phone.calls >= phone.lockAtCall) phone.locked = true;
    if (phone.calls >= phone.dieAtCall) return new Promise<T>(() => {});
    if (phone.delay) {
      await new Promise((resolve) => setTimeout(resolve, phone.delay!()));
    } else {
      await Promise.resolve();
    }
    if (app !== phone.app) return new Promise<T>(() => {});
    return run();
  };
  const refuses = (key: string) =>
    phone.locked && phone.keychain.has(key) && !phone.openWhileLocked.has(key);
  const refused = () => new Error("User interaction is not allowed.");
  return {
    getItemAsync: (key: string) => {
      if (phone.hangNextRead) {
        phone.hangNextRead = false;
        return new Promise<string | null>(() => {});
      }
      return call(() => {
        if (refuses(key)) throw refused();
        if (phone.damaged === key) throw new Error("Could not decrypt.");
        return phone.keychain.get(key) ?? null;
      });
    },
    setItemAsync: (
      key: string,
      value: string,
      options?: { keychainAccessible?: string },
    ) =>
      call(() => {
        if (refuses(key)) throw refused();
        const added = !phone.keychain.has(key);
        if (added && options?.keychainAccessible === "after first unlock") {
          phone.openWhileLocked.add(key);
        }
        if (phone.damaged === key) phone.damaged = null;
        if (phone.dropped !== key) phone.keychain.set(key, value);
      }),
    // Never an error, also when the phone refused.
    deleteItemAsync: (key: string) =>
      call(() => {
        if (refuses(key) && !phone.deletesWhileLocked) return;
        phone.keychain.delete(key);
        phone.openWhileLocked.delete(key);
      }),
    AFTER_FIRST_UNLOCK: "after first unlock",
    WHEN_UNLOCKED: "when unlocked",
  };
}

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: {
    get currentState() {
      return phone.appState;
    },
    addEventListener: (_: string, listener: (state: string) => void) => {
      phone.listeners.add(listener);
      return { remove: () => phone.listeners.delete(listener) };
    },
  },
}));

const reportAuthFailure = vi.hoisted(() => vi.fn());
vi.mock("./sentry/auth-failures", () => ({ reportAuthFailure }));

function setAppState(state: string) {
  phone.appState = state;
  for (const listener of [...phone.listeners]) listener(state);
}

/** Starts the app: nothing in memory, the keychain as it was left. */
async function launch() {
  phone.app += 1;
  phone.calls = 0;
  phone.dieAtCall = Number.POSITIVE_INFINITY;
  phone.lockAtCall = Number.POSITIVE_INFINITY;
  phone.listeners.clear();
  vi.resetModules();
  const app = phone.app;
  vi.doMock("expo-secure-store", () => keychainFor(app));
  return (await import("./session-store")).sessionStore;
}

/** Long enough for every keychain call that is going to land. */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const KEY = "sb-ref-auth-token";
/** Three sizes, as a session's is never the same twice. */
const FIRST = `first ${"a".repeat(1_500)}`;
const SECOND = `second ${"b".repeat(2_900)}`;
const THIRD = `third ${"c".repeat(700)}`;

/** What every build before #8738 wrote for one value, and how it read it. */
const olderBuild = {
  write(value: string) {
    const count = Math.ceil(value.length / 600);
    const put = (key: string, entry: string) => {
      if (!phone.keychain.has(key)) phone.openWhileLocked.delete(key);
      phone.keychain.set(key, entry);
    };
    for (let index = 0; index < count; index += 1) {
      put(`${KEY}.${index}`, value.slice(index * 600, (index + 1) * 600));
    }
    put(KEY, String(count));
  },
  read(): string | null {
    const count = Number.parseInt(phone.keychain.get(KEY) ?? "", 10);
    if (!Number.isInteger(count) || count <= 0) return null;
    let value = "";
    for (let index = 0; index < count; index += 1) {
      const piece = phone.keychain.get(`${KEY}.${index}`);
      if (piece === undefined) return null;
      value += piece;
    }
    return value;
  },
  remove() {
    const count = Number.parseInt(phone.keychain.get(KEY) ?? "", 10) || 0;
    phone.keychain.delete(KEY);
    for (let index = 0; index < count; index += 1) {
      phone.keychain.delete(`${KEY}.${index}`);
    }
  },
};

beforeEach(() => {
  // The last test's app is dead, whatever it was still saving.
  phone.app += 1;
  phone.keychain.clear();
  phone.openWhileLocked.clear();
  phone.locked = false;
  phone.deletesWhileLocked = false;
  phone.damaged = null;
  phone.dropped = null;
  phone.hangNextRead = false;
  phone.delay = null;
  phone.appState = "active";
  reportAuthFailure.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Runs `act` on a phone holding `keychain`, with the app killed at every call
 * it makes in turn, then not at all. Returns the keychain each one left.
 */
async function killedAtEveryCall(
  keychain: Map<string, string>,
  act: (store: Awaited<ReturnType<typeof launch>>) => Promise<unknown>,
) {
  const left: Map<string, string>[] = [];
  for (let dieAt = 1; ; dieAt += 1) {
    phone.keychain = new Map(keychain);
    const store = await launch();
    phone.dieAtCall = dieAt;
    void act(store);
    await settle();
    left.push(phone.keychain);
    if (phone.calls < dieAt) return left;
  }
}

describe("a save cut short", () => {
  it("leaves the old session or the new one, from an older build's save on", async () => {
    olderBuild.write(FIRST);
    const left = await killedAtEveryCall(phone.keychain, async (store) => {
      await store.getItem(KEY);
      store.setItem(KEY, SECOND);
    });
    // The read, then a save of about thirty steps: the sweep did run.
    expect(left.length).toBeGreaterThan(30);

    const seen = new Set<string | null>();
    for (const keychain of left) {
      phone.keychain = keychain;
      seen.add(await (await launch()).getItem(KEY));
    }
    expect([...seen].sort()).toEqual([FIRST, SECOND]);
  });

  it("recovers when the next launch's save is cut short too", async () => {
    // Two pieces, three, then one: small, as every step is cut at every step.
    const [first, second, third] = [700, 1_300, 100].map((length, index) =>
      String(index).repeat(length),
    );
    olderBuild.write(first);
    const once = await killedAtEveryCall(phone.keychain, async (store) => {
      store.setItem(KEY, second);
    });
    for (const keychain of once) {
      phone.keychain = new Map(keychain);
      const found = await (await launch()).getItem(KEY);
      const twice = await killedAtEveryCall(keychain, async (store) => {
        await store.getItem(KEY);
        store.setItem(KEY, third);
      });
      for (const after of twice) {
        phone.keychain = after;
        expect([found, third]).toContain(await (await launch()).getItem(KEY));
      }
      // The uncut one leaves the new session alone, in the older layout.
      expect(olderBuild.read()).toBe(third);
      phone.keychain.delete(`${KEY}.moved`);
      expect(phone.keychain.size).toBe(1 + Math.ceil(third.length / 600));
    }
  }, 30_000);

  it("never leaves a broken session when the cut save was a sign-out", async () => {
    olderBuild.write(FIRST);
    const left = await killedAtEveryCall(phone.keychain, async (store) => {
      store.removeItem(KEY);
    });
    for (const keychain of left) {
      phone.keychain = keychain;
      expect([FIRST, null]).toContain(await (await launch()).getItem(KEY));
    }
    expect(left.at(-1)!.size).toBe(0);
  });

  it("brings no other session back when a sign-out after it is cut short too", async () => {
    olderBuild.write("old".repeat(300));
    const once = await killedAtEveryCall(phone.keychain, async (store) => {
      store.setItem(KEY, "new".repeat(300));
    });
    for (const keychain of once) {
      phone.keychain = new Map(keychain);
      const found = await (await launch()).getItem(KEY);
      const twice = await killedAtEveryCall(keychain, async (store) => {
        store.removeItem(KEY);
      });
      for (const after of twice) {
        phone.keychain = after;
        expect([found, null]).toContain(await (await launch()).getItem(KEY));
      }
    }
  }, 30_000);

  it("leaves a first sign-in whole or not there", async () => {
    const left = await killedAtEveryCall(new Map(), async (store) => {
      store.setItem(KEY, FIRST);
    });
    for (const keychain of left) {
      phone.keychain = keychain;
      expect([FIRST, null]).toContain(await (await launch()).getItem(KEY));
    }
    phone.keychain = left.at(-1)!;
    expect(olderBuild.read()).toBe(FIRST);
  });

  it.each([
    ["save", SECOND],
    ["sign-out", null],
  ])("a later sign-out deletes every piece a cut %s left", async (_, value) => {
    olderBuild.write(FIRST);
    const left = await killedAtEveryCall(phone.keychain, async (store) => {
      if (value === null) store.removeItem(KEY);
      else store.setItem(KEY, value);
    });
    for (const keychain of left) {
      phone.keychain = keychain;
      const store = await launch();
      await store.getItem(KEY);
      store.removeItem(KEY);
      await settle();
      expect([...phone.keychain.keys()]).toEqual([]);
    }
  });
});

describe("older versions of the app", () => {
  it("find a save cut short here once this one has launched again", async () => {
    olderBuild.write(FIRST);
    const left = await killedAtEveryCall(phone.keychain, async (store) => {
      store.setItem(KEY, SECOND);
    });
    for (const keychain of left) {
      phone.keychain = keychain;
      const found = await (await launch()).getItem(KEY);
      await settle();
      expect(olderBuild.read()).toBe(found);
    }
  });

  it("have the last word on what they changed after a save cut short here", async () => {
    olderBuild.write(FIRST);
    const left = await killedAtEveryCall(phone.keychain, async (store) => {
      store.setItem(KEY, SECOND);
    });
    for (const keychain of left) {
      phone.keychain = new Map(keychain);
      olderBuild.write(THIRD);
      expect(await (await launch()).getItem(KEY)).toBe(THIRD);

      olderBuild.remove();
      expect(await (await launch()).getItem(KEY)).toBeNull();

      phone.keychain = new Map(keychain);
      // Half replaced, it reads as signed out there: no sign-out to make.
      if (olderBuild.read() === null) continue;
      olderBuild.remove();
      expect(await (await launch()).getItem(KEY)).toBeNull();
    }
  });

  it("still read a session this one saved", async () => {
    const store = await launch();
    store.setItem(KEY, FIRST);
    store.setItem(KEY, SECOND);
    await settle();
    expect(olderBuild.read()).toBe(SECOND);
  });

  it("keep each piece inside what every phone takes", async () => {
    (await launch()).setItem(KEY, "\u20ac".repeat(4_000));
    await settle();
    for (const piece of phone.keychain.values()) {
      expect(new TextEncoder().encode(piece).length).toBeLessThanOrEqual(2_048);
    }
  });
});

describe("saves that overlap", () => {
  /** Different timings each run, the same ones every time. */
  function timings(seed: number) {
    let state = seed;
    return () => {
      state = (state * 16_807) % 2_147_483_647;
      return state % 4;
    };
  }

  it.each([
    ["the last save", SECOND, [FIRST, THIRD, SECOND]],
    ["nothing, after a sign-out", null, [FIRST, SECOND, null]],
    ["the new member, after a sign-out", THIRD, [FIRST, null, THIRD]],
  ])("leave %s, whatever the timing", async (_, last, values) => {
    vi.useFakeTimers();
    for (let seed = 1; seed <= 36; seed += 1) {
      phone.keychain = new Map();
      const store = await launch();
      phone.delay = timings(seed);
      const gap = timings(seed + 100);
      for (const value of values) {
        if (value === null) store.removeItem(KEY);
        else store.setItem(KEY, value);
        expect(await store.getItem(KEY)).toBe(value);
        await vi.advanceTimersByTimeAsync(gap() * 5);
      }
      await vi.runAllTimersAsync();
      expect(olderBuild.read()).toBe(last);
      if (last === null) expect(phone.keychain.size).toBe(0);
      phone.delay = null;
      expect(await (await launch()).getItem(KEY)).toBe(last);
    }
  });
});

describe("reads", () => {
  it("answer with the new session from the moment its save starts (#8725)", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    const reading = store.getItem(KEY);
    store.setItem(KEY, SECOND);
    expect(await reading).toBe(SECOND);
    expect(await store.getItem(KEY)).toBe(SECOND);
    store.removeItem(KEY);
    expect(await store.getItem(KEY)).toBeNull();
  });

  it("ask the keychain once a launch", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    await store.getItem(KEY);
    const calls = phone.calls;
    phone.locked = true;
    expect(await store.getItem(KEY)).toBe(FIRST);
    expect(phone.calls).toBe(calls);
  });

  it("aren't held up by an earlier one that never comes back", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    phone.hangNextRead = true;
    void store.getItem(KEY);
    expect(await store.getItem(KEY)).toBe(FIRST);
  });

  it("keep an emoji that falls where two pieces meet", async () => {
    const value = `${"x".repeat(599)}\u{1F600}${"y".repeat(700)}`;
    (await launch()).setItem(KEY, value);
    await settle();
    for (const piece of phone.keychain.values()) {
      expect(piece.isWellFormed()).toBe(true);
    }
    expect(await (await launch()).getItem(KEY)).toBe(value);
  });
});

describe("a locked iPhone (#8771)", () => {
  it("takes every save once the app has been opened with this build", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    await store.getItem(KEY);
    await settle();
    expect(olderBuild.read()).toBe(FIRST);

    phone.locked = true;
    setAppState("background");
    store.setItem(KEY, SECOND);
    await settle();
    store.setItem(KEY, THIRD);
    await settle();
    // The app dies without having been opened, and starts again still locked.
    expect(await (await launch()).getItem(KEY)).toBe(THIRD);
    expect(olderBuild.read()).toBe(THIRD);
  });

  it("moves a sign-in an older version made later, once a save shows it", async () => {
    olderBuild.write(FIRST);
    await (await launch()).getItem(KEY);
    await settle();
    // The phone goes back to an older version, and forward again.
    olderBuild.remove();
    olderBuild.write(FIRST);
    const store = await launch();
    await store.getItem(KEY);

    phone.locked = true;
    setAppState("background");
    store.setItem(KEY, SECOND);
    await settle();
    expect(olderBuild.read()).toBe(FIRST);
    phone.locked = false;
    setAppState("active");
    await settle();

    phone.locked = true;
    setAppState("background");
    store.setItem(KEY, THIRD);
    await settle();
    expect(olderBuild.read()).toBe(THIRD);
  });

  it("moves an older build's sign-in once", async () => {
    olderBuild.write(FIRST);
    for (const expected of [true, false]) {
      const store = await launch();
      await store.getItem(KEY);
      const read = phone.calls;
      await settle();
      expect(phone.calls > read).toBe(expected);
    }
  });

  it.each([true, false])(
    "loses no sign-in when it locks and the app dies during the move (deletes land: %s)",
    async (deletesWhileLocked) => {
      const [first, second, third] = [700, 100, 50].map((length, index) =>
        String(index).repeat(length),
      );
      let runs = 0;
      for (let lockAt = 1, done = false; !done; lockAt += 1) {
        for (let dieAt = lockAt; ; dieAt += 1) {
          phone.keychain = new Map();
          phone.openWhileLocked.clear();
          phone.locked = false;
          phone.appState = "active";
          phone.deletesWhileLocked = deletesWhileLocked;
          olderBuild.write(first);
          const store = await launch();
          phone.lockAtCall = lockAt;
          phone.dieAtCall = dieAt;
          void store.getItem(KEY);
          await settle();
          if (phone.locked) setAppState("background");
          store.setItem(KEY, second);
          await settle();
          store.setItem(KEY, third);
          await settle();
          runs += 1;
          const { calls } = phone;
          done = calls < lockAt;

          phone.locked = false;
          phone.appState = "active";
          expect([first, second, third]).toContain(
            await (await launch()).getItem(KEY),
          );
          if (calls < dieAt) break;
        }
      }
      expect(runs).toBeGreaterThan(500);
    },
    60_000,
  );

  it("still guards what isn't the sign-in", async () => {
    const store = await launch();
    store.setItem("frapp.firstpaint.me", "profile");
    await settle();
    expect(phone.keychain.size).toBe(2);
    expect(phone.openWhileLocked.size).toBe(0);
  });
});

describe("a keychain that refuses", () => {
  it.each([KEY, `${KEY}.0`])(
    "one entry (%s) is repaired by the next sign-in",
    async (damaged) => {
      vi.useFakeTimers();
      olderBuild.write(FIRST);
      phone.damaged = damaged;
      const store = await launch();
      const read = store.getItem(KEY);
      await vi.advanceTimersByTimeAsync(4_000);
      expect(await read).toBeNull();
      store.setItem(KEY, SECOND);
      await vi.runAllTimersAsync();
      expect(await (await launch()).getItem(KEY)).toBe(SECOND);
    },
  );

  it("a piece without saying so leaves the old session, reported", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    phone.dropped = `${KEY}.next.2`;
    store.setItem(KEY, SECOND);
    await settle();
    expect(reportAuthFailure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "session_save_failed" }),
    );
    expect(await (await launch()).getItem(KEY)).toBe(FIRST);
  });

  it("is waited on once a launch, and reported once", async () => {
    vi.useFakeTimers();
    olderBuild.write(FIRST);
    phone.locked = true;
    const store = await launch();
    const reads = [store.getItem(KEY), store.getItem(KEY)];
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await Promise.all(reads)).toEqual([null, null]);
    // No timer runs now, so this one has to answer without waiting.
    expect(await store.getItem(KEY)).toBeNull();
    expect(reportAuthFailure).toHaveBeenCalledTimes(1);
  });

  it("is not signed out: a launch on a locked phone waits for the member", async () => {
    vi.useFakeTimers();
    olderBuild.write(FIRST);
    phone.locked = true;
    phone.appState = "background";
    const store = await launch();
    const answered = vi.fn();
    void store.getItem(KEY).then(answered);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(answered).not.toHaveBeenCalled();

    phone.locked = false;
    setAppState("active");
    await vi.advanceTimersByTimeAsync(250);
    expect(answered).toHaveBeenCalledWith(FIRST);
    expect(reportAuthFailure).not.toHaveBeenCalled();
  });

  it("goes to sign-in, reported, when it never answers an open app", async () => {
    vi.useFakeTimers();
    olderBuild.write(FIRST);
    phone.locked = true;
    const store = await launch();
    const answered = vi.fn();
    void store.getItem(KEY).then(answered);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(answered).toHaveBeenCalledWith(null);
    expect(reportAuthFailure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "session_unreadable" }),
    );
    // Nothing was deleted, so a keychain that answers later still has it.
    phone.locked = false;
    expect(await store.getItem(KEY)).toBe(FIRST);
  });

  it("gets a save it refused while locked at the next opening", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    await store.getItem(KEY);
    phone.locked = true;
    setAppState("background");
    store.setItem(KEY, SECOND);
    store.setItem(KEY, THIRD);
    await settle();
    expect(await store.getItem(KEY)).toBe(THIRD);
    expect(olderBuild.read()).toBe(FIRST);

    phone.locked = false;
    setAppState("active");
    await settle();
    expect(olderBuild.read()).toBe(THIRD);
    expect(reportAuthFailure).not.toHaveBeenCalled();
  });

  it("gets a sign-out it refused at the next opening", async () => {
    olderBuild.write(FIRST);
    const store = await launch();
    phone.locked = true;
    store.removeItem(KEY);
    await settle();
    expect(reportAuthFailure).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ code: "session_save_failed" }),
    );

    phone.locked = false;
    setAppState("inactive");
    setAppState("active");
    await settle();
    expect(phone.keychain.size).toBe(0);
  });
});
