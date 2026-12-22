import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveTask } from "./task-card";
import type { TaskExtensionSummary } from "./use-task-extensions";
import {
  confirmBarLabel,
  editFactsOfLive,
  editFactsOfRow,
  groupCopies,
  livePicks,
  markDoneAsks,
  markDoneBarLabel,
  markDoneLabel,
  removalAllowed,
  removedLine,
  rowCantAskForMoreTime,
  rowIsSentBack,
  rowNeedsSignOff,
  seriesDeleteTakesCopy,
  sortCopies,
  taskBarLayout,
  taskDeleteTarget,
  taskEditable,
  taskHistory,
  taskMenuKeys,
  taskDuplicateSeed,
  taskPageMenuEntries,
  taskPageMenuKeys,
  taskPersonMenuKeys,
  taskScreenControls,
  type TaskScreenControls,
  rowIsOverdue,
  rowStatus,
  toTaskRow,
  type TaskRowModel,
} from "./task-page";

/*
 * Moved with the rules from the phone's `lib/tasks/` specs (cutover 3A2,
 * #7001): each group keeps the fixtures it was written against.
 */

describe("a task row off the wire (toTaskRow)", () => {
  const ME = "viewer-1";

  function task(overrides: Record<string, unknown> = {}) {
    return {
      id: "t1",
      title: "Submit ride-share list",
      assignee_id: ME,
      status: "TODO",
      stored_status: "TODO",
      due_date: "2026-08-18",
      completed_at: null,
      point_reward: 5,
      points_awarded: false,
      ...overrides,
    };
  }

  // The server ends a day's task where its assignee is (#8008); this device's
  // day can end sooner or later.
  describe("toTaskRow — overdue by the member's own day (#5774)", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("is overdue once its day is over here, though not yet for its assignee", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 7, 19, 0, 30));
      const row = toTaskRow(task({ status: "TODO" }))!;
      expect(rowStatus(row).status).toBe("OVERDUE");
      // The same row, read before midnight and drawn after.
      expect(rowIsOverdue(row, new Date(2026, 7, 18, 23, 50))).toBe(false);
      expect(rowIsOverdue(row)).toBe(true);
      // What the server will still accept is read off its own answer.
      expect(row.displayStatus).toBe("TODO");
    });

    it("isn't overdue on its own day, whatever the server says", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 7, 18, 21, 30));
      const today = toTaskRow(task({ status: "OVERDUE" }))!;
      expect(rowIsOverdue(today)).toBe(false);
      expect(rowStatus(today).status).toBe("TODO");
      expect(
        rowIsOverdue(
          toTaskRow(task({ status: "OVERDUE", due_date: "2026-08-17" }))!,
        ),
      ).toBe(true);
      expect(
        rowIsOverdue(
          toTaskRow(
            task({
              status: "OVERDUE",
              due_at: new Date(2026, 7, 18, 17).toISOString(),
            }),
          )!,
        ),
      ).toBe(true);
    });
  });

  describe("toTaskRow — photos, proof and send-back (#4635)", () => {
    it("carries the new fields off the wire", () => {
      const row = toTaskRow(
        task({
          status: "IN_PROGRESS",
          stored_status: "IN_PROGRESS",
          proof_kind: "link",
          proof_link: "https://example.com",
          sent_back_at: "2026-08-16T12:00:00Z",
          sent_back_reason: "Floor is still sticky",
          completion_note: "",
          photos: [
            {
              id: "p1",
              kind: "reference",
              storage_path: "a/1.jpg",
              position: 0,
            },
            { id: "bad", kind: "other", storage_path: "a/2.jpg" },
          ],
        }),
      )!;
      expect(row).toMatchObject({
        proofKind: "link",
        proofLink: "https://example.com",
        sentBackAt: "2026-08-16T12:00:00Z",
        sentBackReason: "Floor is still sticky",
        completionNote: null,
        photos: [{ id: "p1", kind: "reference", storage_path: "a/1.jpg" }],
      });
      expect(rowIsSentBack(row)).toBe(true);
      expect(rowNeedsSignOff(row)).toBe(true);
    });

    it("reads a pre-#4635 row as asking for nothing, never sent back", () => {
      const row = toTaskRow(task({ point_reward: null }))!;
      expect(row.proofKind).toBe("none");
      expect(row.photos).toEqual([]);
      expect(rowIsSentBack(row)).toBe(false);
      expect(rowNeedsSignOff(row)).toBe(false);
    });

    it("stops reading Needs changes once it is marked done again", () => {
      const row = toTaskRow(
        task({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          sent_back_at: "2026-08-16T12:00:00Z",
        }),
      )!;
      expect(rowIsSentBack(row)).toBe(false);
    });
  });

  describe("toTaskRow — groups and Up for grabs (tasks.md § Up for grabs)", () => {
    it("reads a group copy's summary and the posting it was claimed from", () => {
      const row = toTaskRow(
        task({
          group: {
            audience: "role",
            target_id: "role-1",
            target_name: "Recruitment",
            total: 6,
            done: 2,
            confirmed: 1,
          },
          group_id: "g1",
          open_task_id: "open-1",
        }),
      )!;
      expect(row.group).toEqual({
        audience: "role",
        targetId: "role-1",
        targetName: "Recruitment",
        total: 6,
        done: 2,
        confirmed: 1,
      });
      expect(row.groupId).toBe("g1");
      expect(row.openTaskId).toBe("open-1");
    });

    it("reads a one-person task as no group, claimed from nothing", () => {
      const row = toTaskRow(task({ group: { total: 3 } }))!;
      expect(row.group).toBeNull();
      expect(row.openTaskId).toBeNull();
    });
  });
});

describe("the task page", () => {
  const NOW = new Date(2026, 10, 18, 12, 0);

  function row(overrides: Record<string, unknown> = {}): TaskRowModel {
    return toTaskRow({
      id: "t1",
      title: "Sweep the porch",
      created_by: "officer",
      assignee_id: "me",
      status: "TODO",
      stored_status: "TODO",
      due_date: "2026-11-20",
      point_reward: 5,
      points_awarded: false,
      proof_kind: "none",
      created_at: new Date(2026, 10, 16, 9, 0).toISOString(),
      ...overrides,
    })!;
  }

  const nameOf = (id: string) => (id === "me" ? "you" : `Name ${id}`);

  describe("taskHistory", () => {
    it("lists what happened, oldest first", () => {
      const lines = taskHistory(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          points_awarded: true,
          completed_at: new Date(2026, 10, 17, 10, 0).toISOString(),
          confirmed_at: new Date(2026, 10, 17, 11, 0).toISOString(),
        }),
        nameOf,
        NOW,
      );
      expect(lines.map((line) => line.title)).toEqual([
        "Assigned by Name officer",
        "Marked done by you",
        "Confirmed",
      ]);
    });

    it("names who sent the latest nudge (#8003)", () => {
      const lines = taskHistory(
        row({
          last_nudged_at: new Date(2026, 10, 18, 9, 0).toISOString(),
          last_nudged_by: "officer",
        }),
        nameOf,
        NOW,
      );
      expect(lines.at(-1)!.title).toBe("Nudged by Name officer");
    });

    it("names who marked it done, an officer doing it for them too (#5732)", () => {
      const done = taskHistory(
        row({
          assignee_id: "moiz",
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 10, 17, 10, 0).toISOString(),
          completed_by: "officer",
        }),
        nameOf,
        NOW,
      );
      expect(done.at(-1)!.title).toBe("Marked done by Name officer");
      const older = taskHistory(
        row({
          assignee_id: "moiz",
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 10, 17, 10, 0).toISOString(),
        }),
        nameOf,
        NOW,
      );
      expect(older.at(-1)!.title).toBe("Marked done by Name moiz");
    });

    it("gives a send-back its reason, and a task that needed no sign-off no Confirmed", () => {
      const sentBack = taskHistory(
        row({
          status: "IN_PROGRESS",
          stored_status: "IN_PROGRESS",
          sent_back_at: new Date(2026, 10, 17, 10, 0).toISOString(),
          sent_back_reason: "Floor is still sticky",
        }),
        nameOf,
        NOW,
      );
      expect(sentBack.at(-1)!.title).toBe("Sent back");
      expect(sentBack.at(-1)!.meta).toContain("Floor is still sticky");

      const at = new Date(2026, 10, 17, 10, 0).toISOString();
      const auto = taskHistory(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          point_reward: null,
          points_awarded: true,
          completed_at: at,
          confirmed_at: at,
        }),
        nameOf,
        NOW,
      );
      expect(auto.map((line) => line.key)).toEqual(["assigned", "done"]);
    });
  });

  describe("taskHistory: a task a group follows (#5473)", () => {
    it("says it was submitted to the group on Marked done", () => {
      const done = taskHistory(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 10, 17, 10, 0).toISOString(),
          followed_by: "tier:t-exec",
          followed_by_name: "Exec board",
        }),
        nameOf,
        NOW,
      );
      expect(done.at(-1)!.meta).toContain("Submitted to Exec board");
      const gone = taskHistory(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 10, 17, 10, 0).toISOString(),
          followed_by: "group:g-gone",
          followed_by_name: null,
        }),
        nameOf,
        NOW,
      );
      expect(gone.at(-1)!.meta).toContain(
        "Submitted to something since deleted",
      );
    });

    it("says nothing more on a task from its creator alone", () => {
      const done = taskHistory(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 10, 17, 10, 0).toISOString(),
        }),
        nameOf,
        NOW,
      );
      expect(done.at(-1)!.meta).not.toContain("Submitted");
    });
  });

  describe("taskScreenControls", () => {
    it("gives a member Mark done on their own task, and nothing an officer has", () => {
      expect(
        taskScreenControls({
          row: row(),
          viewerId: "me",
          canManage: false,
          toggleRefused: false,
        }),
      ).toEqual({
        markDone: true,
        markDoneHere: true,
        markDoneForThem: false,
        confirm: false,
        confirmInMenu: false,
        sendBack: false,
        // Their own To do: chat's card offered Start, and so do these (#5492).
        start: true,
        edit: false,
        removePeople: false,
        reopen: false,
        release: false,
        delete: false,
        deleteForEveryone: false,
        reassign: false,
        duplicate: false,
        // Their own open, dated task (#6096).
        askForMoreTime: true,
        nudge: false,
      });
    });

    it("puts Mark done on the page only for its assignee; an officer gets it in the ⋯, and only with no proof owed", () => {
      const officer = (proofKind: string) =>
        taskScreenControls({
          row: row({ proof_kind: proofKind }),
          viewerId: "officer",
          canManage: true,
          toggleRefused: false,
        });
      expect(officer("none")).toMatchObject({
        markDone: true,
        markDoneHere: false,
        markDoneForThem: true,
      });
      expect(officer("photo")).toMatchObject({
        markDone: true,
        markDoneHere: false,
        markDoneForThem: false,
      });
    });

    it("gives Start to the assignee of a To do only: not once started, not an officer, not while refused", () => {
      const start = (
        overrides: Record<string, unknown>,
        viewerId: string,
        canManage = false,
        toggleRefused = false,
      ) =>
        taskScreenControls({
          row: row(overrides),
          viewerId,
          canManage,
          toggleRefused,
        }).start;
      expect(start({}, "me")).toBe(true);
      // Overdue still reads its stored To do.
      expect(start({ status: "OVERDUE" }, "me")).toBe(true);
      expect(
        start({ status: "IN_PROGRESS", stored_status: "IN_PROGRESS" }, "me"),
      ).toBe(false);
      // The API's move is the assignee's, whatever the officer holds.
      expect(start({}, "officer", true)).toBe(false);
      expect(start({}, "me", false, true)).toBe(false);
    });

    it("gives no Mark done to someone who neither has the task nor manages tasks, or while refused", () => {
      expect(
        taskScreenControls({
          row: row(),
          viewerId: "other",
          canManage: false,
          toggleRefused: false,
        }).markDone,
      ).toBe(false);
      expect(
        taskScreenControls({
          row: row(),
          viewerId: "me",
          canManage: false,
          toggleRefused: true,
        }).markDone,
      ).toBe(false);
    });

    it("refuses Edit once confirmed, and keeps Mark not done the assignee's", () => {
      const waiting = row({
        status: "COMPLETED",
        stored_status: "COMPLETED",
      });
      expect(
        taskScreenControls({
          row: waiting,
          viewerId: "officer",
          canManage: true,
          toggleRefused: false,
        }).reopen,
      ).toBe(false);
      expect(
        taskScreenControls({
          row: waiting,
          viewerId: "me",
          canManage: false,
          toggleRefused: false,
        }).reopen,
      ).toBe(true);
      const confirmed = taskScreenControls({
        row: row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          points_awarded: true,
        }),
        viewerId: "officer",
        canManage: true,
        toggleRefused: false,
      });
      expect(confirmed.edit).toBe(false);
      expect(confirmed.delete).toBe(true);
    });

    it("offers Remove people and Delete for everyone only on a group's copy", () => {
      const controls = taskScreenControls({
        row: row({ group_id: "g1" }),
        viewerId: "officer",
        canManage: true,
        toggleRefused: false,
      });
      expect(controls.removePeople).toBe(true);
      expect(controls.deleteForEveryone).toBe(true);
    });
  });

  describe("Confirm and Send back (#5513)", () => {
    /** A member's completion, waiting on an officer: points, no proof. */
    const WAITING = {
      status: "COMPLETED",
      stored_status: "COMPLETED",
      completed_at: "2026-11-18T09:00:00.000Z",
    };
    const controlsFor = (
      overrides: Record<string, unknown>,
      viewerId: string | null = "officer",
      canManage = true,
      toggleRefused = false,
    ) =>
      taskScreenControls({
        row: row({ ...WAITING, ...overrides }),
        viewerId,
        canManage,
        toggleRefused,
      });

    it("gives an officer both on someone else's completion, and no Mark done", () => {
      const controls = controlsFor({});
      expect(controls.confirm).toBe(true);
      expect(controls.sendBack).toBe(true);
      expect(controls.confirmInMenu).toBe(true);
      expect(controls.markDone).toBe(false);
      // A proof task: the screen shows the proof, a row's menu can't.
      const proof = controlsFor({ proof_kind: "photo", point_reward: null });
      expect(proof.confirm).toBe(true);
      expect(proof.confirmInMenu).toBe(false);
    });

    it("gives no Confirm on the viewer's own completion (the API refuses a self-confirm), and Mark not done in Send back's place", () => {
      const own = controlsFor({ assignee_id: "officer" });
      expect(own.confirm).toBe(false);
      expect(own.sendBack).toBe(false);
      expect(own.reopen).toBe(true);
    });

    it("gives Send back alone, as chat's card does, on a completion that needed no sign-off", () => {
      // Signed off as it was marked: nothing was paid, so it can go back.
      const auto = controlsFor({
        point_reward: null,
        points_awarded: true,
        confirmed_at: WAITING.completed_at,
      });
      expect(auto.sendBack).toBe(true);
      expect(auto.confirm).toBe(false);
      expect(auto.confirmInMenu).toBe(false);
      // Not paid yet and needing no sign-off: nothing to confirm either.
      const unpaid = controlsFor({ point_reward: null });
      expect(unpaid.sendBack).toBe(true);
      expect(unpaid.confirm).toBe(false);
      expect(taskMenuKeys(auto)).toEqual(["sendBack", "duplicate", "delete"]);
    });

    it("gives neither without tasks:manage, once an officer confirmed it, before it's done, or while refused", () => {
      const none = (controls: ReturnType<typeof controlsFor>) =>
        [controls.confirm, controls.sendBack, controls.confirmInMenu].some(
          Boolean,
        );
      expect(none(controlsFor({}, "officer", false))).toBe(false);
      expect(none(controlsFor({}, null))).toBe(false);
      expect(
        none(
          controlsFor({
            points_awarded: true,
            confirmed_at: "2026-11-18T10:00:00.000Z",
          }),
        ),
      ).toBe(false);
      expect(
        none(
          controlsFor({ status: "IN_PROGRESS", stored_status: "IN_PROGRESS" }),
        ),
      ).toBe(false);
      // Paid without a `confirmed_at`: the ledger's flag alone shuts Confirm.
      expect(controlsFor({ points_awarded: true }).confirm).toBe(false);
      expect(none(controlsFor({}, "officer", true, true))).toBe(false);
    });

    it("puts Confirm then Send back first in a row's menu, Confirm only with no proof to see", () => {
      expect(taskMenuKeys(controlsFor({}))).toEqual([
        "confirm",
        "sendBack",
        "edit",
        "reassign",
        "duplicate",
        "delete",
      ]);
      expect(
        taskMenuKeys(controlsFor({ proof_kind: "link", point_reward: null })),
      ).toEqual(["sendBack", "edit", "reassign", "duplicate", "delete"]);
      // The group's row acts only as a group: no review there.
      expect(taskMenuKeys(controlsFor({ group_id: "g1" }), "group")).toEqual([
        "removePeople",
        "duplicate",
        "deleteForEveryone",
      ]);
    });

    it("names the payout on Confirm beside two rounds, else in its hint", () => {
      expect(confirmBarLabel(10, 2)).toEqual({
        label: "Confirm · +10 pts",
        hint: undefined,
      });
      expect(confirmBarLabel(10, 3)).toEqual({
        label: "Confirm",
        hint: "Awards +10 pts.",
      });
      expect(confirmBarLabel(null, 3)).toEqual({
        label: "Confirm",
        hint: undefined,
      });
    });

    it("lays an officer's usual review out as Confirm with its payout, Send back, and Edit in More", () => {
      const layout = taskBarLayout({
        controls: controlsFor({}),
        removePeople: false,
        otherMoreRows: 1, // Delete
      });
      expect(layout).toEqual({
        sendBackRound: true,
        sendBackInMore: false,
        editRound: false,
        editInMore: true,
        askRound: false,
        askInMore: false,
        moreShown: true,
        rounds: 2,
      });
      expect(confirmBarLabel(10, layout.rounds).label).toBe(
        "Confirm · +10 pts",
      );
    });

    it("keeps Send back a round until the bar holds three others, then leads More with it", () => {
      // A group's copy: Remove people and More beside Send back; three rounds.
      const group = taskBarLayout({
        controls: controlsFor({ group_id: "g1" }),
        removePeople: true,
        otherMoreRows: 2,
      });
      expect(group.sendBackRound).toBe(true);
      expect(group.rounds).toBe(3);
      // No Confirm (no sign-off needed, not paid yet), so Edit stays a round:
      // Edit, Remove people and More leave Send back no room.
      const crowded = taskBarLayout({
        controls: controlsFor({ group_id: "g1", point_reward: null }),
        removePeople: true,
        otherMoreRows: 2,
      });
      expect(crowded).toMatchObject({
        sendBackRound: false,
        sendBackInMore: true,
        editRound: true,
        rounds: 3,
      });
    });
  });

  describe("taskMenuKeys (#5492)", () => {
    const keysFor = (
      overrides: Record<string, unknown>,
      viewerId: string,
      canManage: boolean,
      scope?: "copy" | "group",
    ) =>
      taskMenuKeys(
        taskScreenControls({
          row: row(overrides),
          viewerId,
          canManage,
          toggleRefused: false,
        }),
        scope,
      );

    it("gives a member only Mark done, Start and Ask for more time on their own To do", () => {
      expect(keysFor({}, "me", false)).toEqual([
        "markDone",
        "start",
        "askForMoreTime",
      ]);
    });

    it("gives a member nothing on a task that isn't theirs", () => {
      expect(keysFor({}, "other", false)).toEqual([]);
    });

    it("gives an officer on a member's task everything but Remove people, Delete last", () => {
      expect(keysFor({}, "officer", true)).toEqual([
        "markDone",
        "edit",
        "reassign",
        "duplicate",
        "delete",
      ]);
    });

    it("gives an officer on a group's copy Remove people, Delete for everyone, and Reassign for that copy (#5514)", () => {
      expect(keysFor({ group_id: "g1" }, "officer", true)).toEqual([
        "markDone",
        "edit",
        // Hands over this one copy: the instance edit takes `assignee_id`.
        "reassign",
        "removePeople",
        "duplicate",
        "delete",
        "deleteForEveryone",
      ]);
    });

    it("gives a Calendar row standing for every copy only the group's actions", () => {
      expect(keysFor({ group_id: "g1" }, "officer", true, "group")).toEqual([
        "removePeople",
        "duplicate",
        "deleteForEveryone",
      ]);
    });

    it("leaves a confirmed task with no Mark done, Edit or Reassign", () => {
      const confirmed = {
        status: "COMPLETED",
        stored_status: "COMPLETED",
        points_awarded: true,
      };
      expect(keysFor(confirmed, "officer", true)).toEqual([
        "duplicate",
        "delete",
      ]);
      expect(keysFor(confirmed, "me", false)).toEqual([]);
    });

    it("gives the assignee Mark not done on their unconfirmed completion", () => {
      expect(
        keysFor(
          { status: "COMPLETED", stored_status: "COMPLETED" },
          "me",
          false,
        ),
      ).toEqual(["reopen"]);
    });
  });

  describe("Who has it", () => {
    const data = [
      { ...rawCopy("a"), status: "COMPLETED", points_awarded: true },
      { ...rawCopy("b"), status: "OVERDUE" },
      rawCopy("c"),
      { ...rawCopy("d"), status: "COMPLETED" },
      { ...rawCopy("x"), group_id: "other" },
    ];

    function rawCopy(assignee: string): Record<string, unknown> {
      return {
        id: `copy-${assignee}`,
        title: "Form",
        assignee_id: assignee,
        status: "TODO",
        group_id: "g1",
      };
    }

    it("reads the group's copies off the list, what's left first", () => {
      const copies = sortCopies(groupCopies(data, "g1"), (id) => id);
      expect(copies.map((copy) => copy.assigneeId)).toEqual([
        "b",
        "c",
        "d",
        "a",
      ]);
      expect(groupCopies(data, null)).toEqual([]);
    });

    it("allows a removal of some copies, never none or every one", () => {
      const copies = groupCopies(data, "g1");
      expect(removalAllowed(new Set(), copies)).toEqual({
        ok: false,
        everyone: false,
        count: 0,
      });
      expect(removalAllowed(new Set(["b", "c"]), copies).ok).toBe(true);
      // "a" is confirmed, so it can't be among the picks: the rest isn't everyone.
      expect(removalAllowed(new Set(["a", "b", "c", "d"]), copies)).toEqual({
        ok: true,
        everyone: false,
        count: 3,
      });
      const open = copies.filter((copy) => copy.assigneeId !== "a");
      expect(removalAllowed(new Set(["b", "c", "d"]), open)).toEqual({
        ok: false,
        everyone: true,
        count: 3,
      });
    });

    it("counts only picks still among the removable copies, so a stale one can't read as everyone", () => {
      const copies = groupCopies(data, "g1");
      // "x" left on a refetch, "a" is confirmed.
      expect([...livePicks(new Set(["b", "x", "a"]), copies)]).toEqual(["b"]);
      const two = copies.filter((copy) =>
        ["b", "c"].includes(copy.assigneeId!),
      );
      expect(removalAllowed(new Set(["b", "gone", "also-gone"]), two)).toEqual({
        ok: true,
        everyone: false,
        count: 1,
      });
    });
  });

  describe("removedLine", () => {
    it("says nothing changed when every pick had already left", () => {
      expect(removedLine(0)).toBe("They were already off this task.");
      expect(removedLine(1)).toBe("Took 1 person out of this task.");
      expect(removedLine(2)).toBe("Took 2 people out of this task.");
    });
  });

  describe("Mark done in the bar", () => {
    it("offers no Mark done on a status this build can't move", () => {
      expect(
        taskScreenControls({
          row: row({ status: "ARCHIVED", stored_status: "ARCHIVED" }),
          viewerId: "me",
          canManage: true,
          toggleRefused: false,
        }).markDone,
      ).toBe(false);
    });

    it("gives an officer who isn't the assignee Mark done", () => {
      expect(
        taskScreenControls({
          row: row(),
          viewerId: "officer",
          canManage: true,
          toggleRefused: false,
        }).markDone,
      ).toBe(true);
    });

    it("shortens the verb beside two or more rounds, and says the proof in its hint", () => {
      expect(markDoneBarLabel("photo", 1)).toEqual({
        label: "Mark done with a photo",
        hint: undefined,
      });
      expect(markDoneBarLabel("photo", 3)).toEqual({
        label: "Mark done",
        hint: "Mark done with a photo.",
      });
      expect(markDoneBarLabel("none", 3)).toEqual({
        label: "Mark done",
        hint: undefined,
      });
    });
  });

  describe("Delete on a repeating task (#5119)", () => {
    const series = {
      recurrence_rule: "FREQ=WEEKLY;BYDAY=MO;TZID=America/New_York",
      next_due_date: "2026-11-30",
      ended: false,
    };

    it("sends each answer as the delete it means", () => {
      expect(taskDeleteTarget("t1", "instance")).toBe("t1");
      expect(taskDeleteTarget("t1", "series")).toEqual({
        id: "t1",
        scope: "series",
      });
      expect(taskDeleteTarget("t1", "group")).toEqual({
        id: "t1",
        scope: "group",
      });
    });

    it("knows a stopped repeat takes only an untouched copy still to come", () => {
      expect(seriesDeleteTakesCopy(row({ series }))).toBe(true);
      expect(
        seriesDeleteTakesCopy(
          row({ series, status: "IN_PROGRESS", stored_status: "IN_PROGRESS" }),
        ),
      ).toBe(false);
      expect(seriesDeleteTakesCopy(row({ series, status: "OVERDUE" }))).toBe(
        false,
      );
      expect(
        seriesDeleteTakesCopy(
          row({
            series,
            subtasks: [
              { id: "s1", title: "Mop", done_at: "2026-11-18T12:00:00Z" },
            ],
          }),
        ),
      ).toBe(false);
    });
  });

  describe("Ask for more time on the task screen (#6096)", () => {
    const controls = (overrides: Record<string, unknown>, viewerId = "me") =>
      taskScreenControls({
        row: row(overrides),
        viewerId,
        canManage: false,
        toggleRefused: false,
      });

    it("is the assignee's on an open, dated task, and nobody else's", () => {
      expect(controls({}).askForMoreTime).toBe(true);
      expect(controls({}, "officer").askForMoreTime).toBe(false);
      expect(controls({ fixed_deadline: true }).askForMoreTime).toBe(false);
      expect(controls({ due_date: null }).askForMoreTime).toBe(false);
    });

    it("is in the row's long-press menu after Start", () => {
      expect(taskMenuKeys(controls({}))).toEqual([
        "markDone",
        "start",
        "askForMoreTime",
      ]);
    });

    it("is a round beside Mark done alone, else in More, so the pill keeps its verb", () => {
      // Started: nothing else on the bar.
      const alone = taskBarLayout({
        controls: {
          confirm: false,
          sendBack: false,
          edit: false,
          askForMoreTime: true,
        },
        removePeople: false,
        otherMoreRows: 0,
      });
      expect(alone).toMatchObject({
        askRound: true,
        askInMore: false,
        moreShown: false,
        rounds: 1,
      });
      // A To do: Start is in More, so Ask joins it there.
      const withMore = taskBarLayout({
        controls: {
          confirm: false,
          sendBack: false,
          edit: false,
          askForMoreTime: true,
        },
        removePeople: false,
        otherMoreRows: 1, // Start
      });
      expect(withMore).toMatchObject({
        askRound: false,
        askInMore: true,
        moreShown: true,
        rounds: 1,
      });
      // An officer's own task: Edit, Remove people and More fill the bar.
      const full = taskBarLayout({
        controls: {
          confirm: false,
          sendBack: false,
          edit: true,
          askForMoreTime: true,
        },
        removePeople: true,
        otherMoreRows: 1,
      });
      expect(full).toMatchObject({
        askRound: false,
        askInMore: true,
        moreShown: true,
        rounds: 3,
      });
    });
  });
});

describe("more time on a task row (#6096)", () => {
  function row(overrides: Record<string, unknown> = {}): TaskRowModel {
    return toTaskRow({
      id: "t1",
      title: "Sweep the porch",
      created_by: "officer",
      assignee_id: "me",
      status: "TODO",
      stored_status: "TODO",
      due_date: "2026-11-20",
      points_awarded: false,
      ...overrides,
    })!;
  }

  const summary = (
    overrides: Record<string, unknown> = {},
  ): TaskExtensionSummary =>
    ({
      id: "x1",
      status: "approved",
      reason: "Shift ran late",
      from_due_date: "2026-11-20",
      from_due_at: null,
      to_due_date: "2026-11-21",
      to_due_at: null,
      needs_officer: null,
      auto_approved: false,
      decline_reason: null,
      decided_at: "2026-11-18T10:00:00.000Z",
      created_at: "2026-11-18T09:00:00.000Z",
      ...overrides,
    }) as TaskExtensionSummary;

  describe("reading a task's extension (#6096)", () => {
    it("reads fixed_deadline, the latest request and whether the member is blocked", () => {
      const read = row({
        fixed_deadline: true,
        extension: summary({ needs_officer: "over_a_day", status: "pending" }),
        extension_requests_blocked: true,
      });
      expect(read.fixedDeadline).toBe(true);
      expect(read.extension?.status).toBe("pending");
      expect(read.extension?.needs_officer).toBe("over_a_day");
      expect(read.extensionRequestsBlocked).toBe(true);
    });

    it("drops a request in a shape this build can't read", () => {
      expect(
        row({ extension: { id: "x", status: "lost" } }).extension,
      ).toBeNull();
      expect(
        row({ extension: summary({ needs_officer: "new_reason" }) }).extension
          ?.needs_officer,
      ).toBeNull();
    });
  });

  describe("rowCantAskForMoreTime", () => {
    it("lets the assignee of an open, dated task ask", () => {
      expect(rowCantAskForMoreTime(row(), "me")).toBeNull();
    });

    it("says why not, in the shared rule's order", () => {
      expect(rowCantAskForMoreTime(row(), "someone-else")).toBe("not_mine");
      expect(rowCantAskForMoreTime(row({ due_date: null }), "me")).toBe(
        "no_due",
      );
      expect(rowCantAskForMoreTime(row({ fixed_deadline: true }), "me")).toBe(
        "fixed",
      );
      expect(
        rowCantAskForMoreTime(
          row({ extension: summary({ status: "pending" }) }),
          "me",
        ),
      ).toBe("waiting");
      expect(
        rowCantAskForMoreTime(row({ extension_requests_blocked: true }), "me"),
      ).toBe("blocked");
      expect(
        rowCantAskForMoreTime(
          row({ status: "COMPLETED", stored_status: "COMPLETED" }),
          "me",
        ),
      ).toBe("done");
    });
  });
});

describe("editing from a task row (#5514)", () => {
  function row(overrides: Record<string, unknown> = {}): TaskRowModel {
    return toTaskRow({
      id: "t1",
      title: "Sweep",
      description: "Front and back.",
      created_by: "officer",
      assignee_id: "u1",
      status: "TODO",
      stored_status: "TODO",
      due_date: "2026-09-30",
      due_at: null,
      point_reward: 5,
      points_awarded: false,
      confirmed_at: null,
      proof_kind: "none",
      photos: [],
      ...overrides,
    })!;
  }

  describe("who may edit (#5514)", () => {
    it("is a tasks:manage holder's, until the task is confirmed", () => {
      const can = (overrides: Record<string, unknown>, manage = true) =>
        taskEditable(editFactsOfRow(row(overrides)), manage);
      expect(can({})).toBe(true);
      expect(can({}, false)).toBe(false);
      expect(can({ points_awarded: true })).toBe(false);
      expect(can({ confirmed_at: "2026-09-29T10:00:00.000Z" })).toBe(false);
      // The fields need an assignee; a task with no due date (#5761) is
      // editable, and its Due field can give it one.
      expect(can({ due_date: null })).toBe(true);
      expect(can({ assignee_id: null })).toBe(false);
    });

    it("reads a chat card's live task by the same rule", () => {
      const live = {
        points_awarded: false,
        confirmed_at: null,
        assignee_id: "u1" as string | undefined,
        due: "2026-09-30" as string | undefined,
      } as LiveTask;
      expect(taskEditable(editFactsOfLive(live), true)).toBe(true);
      // Up for grabs: no assignee yet, so nothing for the screen to edit.
      expect(
        taskEditable(
          editFactsOfLive({ ...live, assignee_id: undefined }),
          true,
        ),
      ).toBe(false);
      // Signed off as it was marked, with no points paid.
      expect(
        taskEditable(
          editFactsOfLive({ ...live, confirmed_at: "2026-09-29T10:00:00Z" }),
          true,
        ),
      ).toBe(false);
      expect(taskEditable(editFactsOfLive({ ...live, due: null }), true)).toBe(
        true,
      );
    });
  });
});

describe("Mark done (#4635)", () => {
  describe("markDoneAsks (#4635)", () => {
    it("opens the sheet for a Photo or Link task, or a sent-back one", () => {
      expect(markDoneAsks({ proofKind: "none", sentBack: false })).toBe(false);
      expect(markDoneAsks({ proofKind: "photo", sentBack: false })).toBe(true);
      expect(markDoneAsks({ proofKind: "link", sentBack: false })).toBe(true);
      expect(markDoneAsks({ proofKind: "none", sentBack: true })).toBe(true);
    });
  });

  describe("markDoneLabel", () => {
    it("names what the task asks for, in web's words", () => {
      expect(markDoneLabel("Mark done", "none")).toBe("Mark done");
      expect(markDoneLabel("Mark done", "photo")).toBe(
        "Mark done with a photo",
      );
      expect(markDoneLabel("Mark done", "link")).toBe("Mark done with a link");
    });
  });
});

describe("a task page's ⋯ (#7897)", () => {
  const none: TaskScreenControls = {
    markDone: false,
    markDoneHere: false,
    markDoneForThem: false,
    confirm: false,
    confirmInMenu: false,
    sendBack: false,
    edit: false,
    removePeople: false,
    reopen: false,
    start: false,
    release: false,
    delete: false,
    deleteForEveryone: false,
    reassign: false,
    duplicate: false,
    askForMoreTime: false,
    nudge: false,
  };

  it("puts an officer's Mark done for them first, and never on their own task", () => {
    expect(taskPageMenuKeys({ ...none, markDoneForThem: true })).toEqual([
      "markDoneForThem",
      "copyLink",
      "sendInChat",
    ]);
  });

  it("gives a member Copy link beside Start, so no menu is one row", () => {
    expect(taskPageMenuKeys({ ...none, start: true })).toEqual([
      "start",
      "copyLink",
      "sendInChat",
    ]);
    expect(taskPageMenuKeys(none)).toEqual(["copyLink", "sendInChat"]);
  });

  it("gives an officer Duplicate and Copy link, then the deletes after a line", () => {
    const keys = taskPageMenuKeys({
      ...none,
      duplicate: true,
      delete: true,
      deleteForEveryone: true,
    });
    expect(keys).toEqual([
      "duplicate",
      "copyLink",
      "sendInChat",
      "delete",
      "deleteForEveryone",
    ]);
    expect(taskPageMenuEntries(keys, (key) => key)).toEqual([
      "duplicate",
      "copyLink",
      "sendInChat",
      "separator",
      "delete",
      "deleteForEveryone",
    ]);
  });

  it("puts a person's rare answers in their row's menu, Take off last", () => {
    expect(
      taskPersonMenuKeys({ review: true, extensionId: "x", removable: true }),
    ).toEqual(["sendBack", "decline", "takeOff"]);
    // Nudge first, for the giver or an officer on someone's open part (#8003).
    expect(
      taskPersonMenuKeys({
        nudge: true,
        review: false,
        extensionId: null,
        removable: true,
      }),
    ).toEqual(["nudge", "takeOff"]);
    expect(
      taskPersonMenuKeys({
        review: false,
        extensionId: null,
        removable: false,
      }),
    ).toEqual([]);
  });
});

describe("a task's Duplicate (#7897)", () => {
  const NOW = new Date(2026, 11, 14, 12, 0);
  function row(extra: Record<string, unknown> = {}): TaskRowModel {
    return toTaskRow({
      id: "t1",
      title: "Sweep the porch",
      description: "Front and back",
      status: "COMPLETED",
      stored_status: "COMPLETED",
      due_date: "2026-12-20",
      assignee_id: "a",
      points_awarded: true,
      point_reward: 4,
      proof_kind: "photo",
      fixed_deadline: true,
      followed_by: "role:exec",
      subtasks: [{ id: "s1", title: "Front", done: true }],
      ...extra,
    })!;
  }

  it("keeps its words, who, points, proof, steps, From and an ahead day", () => {
    expect(taskDuplicateSeed(row(), [], NOW, () => true)).toMatchObject({
      title: "Sweep the porch",
      description: "Front and back",
      assigneeIds: ["a"],
      due: "2026-12-20",
      pointReward: 4,
      proofKind: "photo",
      steps: ["Front"],
      followedBy: "role:exec",
      fixedDeadline: true,
    });
  });

  it("drops a From the viewer isn't in, which the API would refuse", () => {
    expect(
      taskDuplicateSeed(row(), [], NOW, (entry) => entry === "role:social")
        .followedBy,
    ).toBeNull();
  });

  it("drops a time that has gone on a day still ahead", () => {
    const seed = taskDuplicateSeed(
      row({
        due_date: "2026-12-14",
        due_at: new Date(2026, 11, 14, 9, 0).toISOString(),
      }),
      [],
      NOW,
    );
    expect(seed).toMatchObject({ due: "2026-12-14", dueAt: null });
    const later = new Date(2026, 11, 14, 18, 0).toISOString();
    expect(
      taskDuplicateSeed(row({ due_date: "2026-12-14", due_at: later }), [], NOW)
        .dueAt,
    ).toBe(later);
  });

  it("drops a day that has gone, and its fixed deadline", () => {
    expect(
      taskDuplicateSeed(row({ due_date: "2026-12-01" }), [], NOW),
    ).toMatchObject({ due: null, dueAt: null, fixedDeadline: false });
  });

  it("gives a group's copy to every person the group's copies went to", () => {
    expect(
      taskDuplicateSeed(
        row({ group_id: "g", assignee_id: "a" }),
        ["a", "b", "b"],
        NOW,
      ).assigneeIds,
    ).toEqual(["a", "b"]);
    // One person's task goes to them, whatever else is passed.
    expect(taskDuplicateSeed(row(), ["x"], NOW).assigneeIds).toEqual(["a"]);
  });
});
