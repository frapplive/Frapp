"use client";

import { type KeyboardEvent, type ReactNode } from "react";
import { Loader2, X } from "lucide-react";
import {
  useBackworkCourseEdit,
  useBackworkCourses,
  useSaveBackworkCourse,
  type CourseTarget,
} from "@repo/hooks";
import {
  MAX_COURSE_NAME_LENGTH,
  MAX_COURSE_NICKNAME_LENGTH,
} from "@repo/validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SubscriptionGate } from "@/components/shared/subscription-gate";
import type { BackworkCourse } from "@repo/hooks/backwork-library";
import { useToast } from "@/lib/hooks/use-toast";
import { asArray, getErrorMessage } from "@/lib/utils";

export type { CourseTarget };

/**
 * "Name MATH 1010": a course's name and the nicknames members call it
 * (#3848), opened from a `/backwork` row's menu. The edit itself is
 * `useBackworkCourseEdit` in `@repo/hooks`, which the new look's Backwork
 * view draws too (3C12, #7304).
 *
 * The save is a paid-ops write, gated like the department rename.
 */
export function useBackworkCourseDialog(
  gate: SubscriptionGate,
  isAdmin: boolean,
): {
  requestCourseName: (target: CourseTarget) => void;
  dialog: ReactNode;
  /**
   * Whether the course list has loaded. Until it has, the dialog can't tell a
   * named course from an unnamed one, so the page offers no entry into it.
   */
  ready: boolean;
} {
  const { toast } = useToast();
  const coursesQuery = useBackworkCourses();
  const save = useSaveBackworkCourse();
  const edit = useBackworkCourseEdit(
    asArray<BackworkCourse>(coursesQuery.data),
    isAdmin,
  );
  const {
    target,
    shown,
    name,
    nameLocked,
    namedMeanwhile,
    chips,
    draft,
    setDraft,
    saving,
    setSaving,
  } = edit;
  const setTarget = (next: null) => {
    if (next === null) edit.close();
  };
  const nicknames = chips.map((c) => c.text);

  function onNicknameKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    // Enter adds a chip; it must not submit the form.
    event.preventDefault();
    if (draft.trim()) edit.addDraft();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || !gate.allowed) return;
    const body = edit.body();
    if (!body) {
      toast({ title: "Nothing to save", description: "Nothing changed." });
      setTarget(null);
      return;
    }
    setSaving(true);
    try {
      await save.mutateAsync(body);
      toast({ title: `Saved ${target.label}` });
      setTarget(null);
    } catch (error) {
      toast({
        title: "Couldn't save the course",
        description: getErrorMessage(error, "Something went wrong."),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  const dialog = (
    <Dialog
      open={!!target}
      onOpenChange={(next) => {
        if (!next && !saving) setTarget(null);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Name {shown?.label}</DialogTitle>
            <DialogDescription>
              What members call this class. Any of these names finds its files.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="bw-course-name">Course name</Label>
            <Input
              id="bw-course-name"
              value={name}
              onChange={(event) => edit.setName(event.target.value)}
              placeholder="Calculus I"
              maxLength={MAX_COURSE_NAME_LENGTH}
              autoFocus={!nameLocked}
              readOnly={nameLocked}
              aria-describedby={nameLocked ? "bw-course-name-locked" : undefined}
              disabled={saving}
            />
            {nameLocked ? (
              <p id="bw-course-name-locked" className="text-caption text-muted-foreground">
                {namedMeanwhile
                  ? "Someone just named this course. Only a backwork admin can change it."
                  : "Only a backwork admin can change a name that’s set."}
              </p>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="bw-course-nickname">Also called</Label>
            {nicknames.length ? (
              <ul className="flex flex-wrap gap-1.5" aria-label="Nicknames">
                {chips.map((chip) => (
                  <li
                    key={chip.key}
                    className="inline-flex h-6 items-center rounded-sm border border-input bg-card px-2 text-caption font-semibold"
                  >
                    {chip.text}
                    {edit.removable(chip) ? (
                      <button
                        type="button"
                        className="-mr-1 ml-1 inline-flex h-4 w-4 items-center justify-center rounded-xs text-muted-foreground hover:text-foreground"
                        aria-label={`Remove ${chip.text}`}
                        disabled={saving}
                        onClick={() => edit.removeNickname(chip)}
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <Input
              id="bw-course-nickname"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onNicknameKey}
              placeholder="Calc 1, then Enter"
              maxLength={MAX_COURSE_NICKNAME_LENGTH}
              autoFocus={nameLocked}
              disabled={saving || edit.full}
              aria-describedby="bw-course-nickname-help"
            />
            <p id="bw-course-nickname-help" className="text-caption text-muted-foreground">
              Numbers match either way: “Calc 1” also finds “Calc I”.
            </p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTarget(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" {...gate.controlProps(saving)}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  // Loaded at least once; a background refetch error keeps the data.
  return { requestCourseName: edit.open, dialog, ready: coursesQuery.data !== undefined };
}
