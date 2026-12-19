"use client";

import { useState, type FormEvent } from "react";
import {
  BACKWORK_WORDS,
  backworkDetails,
  useBackworkCourseEdit,
  useDeleteBackworkCourse,
  useDeleteBackworkResource,
  useDeleteDepartment,
  useDeleteProfessor,
  useMergeDepartments,
  useMergeProfessors,
  useSaveBackworkCourse,
  useUpdateDepartment,
  useUpdateProfessor,
  type BackworkCourse,
  type BackworkDepartment,
  type BackworkProfessor,
  type LibraryRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  MAX_COURSE_NAME_LENGTH,
  MAX_COURSE_NICKNAME_LENGTH,
} from "@repo/validation";
import { toastLine } from "../../root/toast-bridge";
import { Button } from "../../ui/button";
import { Chip } from "../../ui/chip";
import { Dialog } from "../../ui/dialog";
import { Field, TextField } from "../../ui/field";
import { Picker } from "../../ui/picker";
import { toast } from "../../ui/toast";

/**
 * The Backwork view's dialogs on web (3C12, #7304): Details, Delete, a
 * course's name and nicknames, and an admin's rename, merge and (from the
 * clean-up list, #7713) delete of a professor, a department or a course's
 * name. Each is the kit's short `Dialog`, as
 * Resources' Rename and Delete are; the rules are today's
 * (`spec/behavior/backwork.md` § Course Names, § Taxonomy Admin).
 *
 * Every write here is paid: `hold` (the chapter's plan, or no connection)
 * greys its button and says why, and the menu that opens them greys them
 * first.
 */

export type TaxonomyTarget = {
  entity: "professor" | "department";
  id: string;
  /** "Dr. Alvarez", or the department's code. */
  label: string;
  /** What the field starts from: a professor's name, a department's full name. */
  current: string;
};

/** A file's facts, one to a line, as Documents' Details shows them. */
export function BackworkDetailsDialog({
  row,
  onClose,
}: {
  row: LibraryRow | null;
  onClose: () => void;
}) {
  const lines = row ? backworkDetails(row) : [];
  return (
    <Dialog
      track="backwork-dialogs: row title"
      open={row !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={row?.title ?? BACKWORK_WORDS.details}
      actions={
        <Button size="small" onClick={onClose}>
          {BACKWORK_WORDS.close}
        </Button>
      }
    >
      <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-2 fr:text-label">
        {lines.map((line) => (
          <div key={line.label} className="fr:flex fr:items-baseline fr:gap-5">
            <dt className="fr:shrink-0 fr:text-text-muted">{line.label}</dt>
            <dd className="fr:m-0 fr:ml-auto fr:min-w-0 fr:truncate fr:text-right fr:text-text">
              {line.value}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

/** Delete, for `backwork:admin`, behind this confirm (§ Browsing and Search). */
export function DeleteBackworkDialog({
  row,
  hold,
  onClose,
}: {
  row: LibraryRow | null;
  hold: string | null;
  onClose: () => void;
}) {
  const remove = useDeleteBackworkResource();
  return (
    <Dialog
      track="backwork-dialogs: delete file"
      open={row !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={row ? BACKWORK_WORDS.deleteFile(row.title) : ""}
      line={BACKWORK_WORDS.deleteFileLine}
      actions={
        <>
          <Button size="small" onClick={onClose}>
            {BACKWORK_WORDS.cancel}
          </Button>
          <Button
            size="small"
            variant="danger"
            pending={remove.isPending}
            unmet={hold}
            onClick={() => {
              if (!row || hold) return;
              remove.mutate(row.resource.id, {
                onSuccess: () => {
                  toast({ line: BACKWORK_WORDS.deleted });
                  onClose();
                },
                onError: (error) =>
                  toast({
                    line: toastLine(
                      BACKWORK_WORDS.cantDelete,
                      errorCopy(error),
                    ),
                  }),
              });
            }}
          >
            {BACKWORK_WORDS.delete}
          </Button>
        </>
      }
    />
  );
}

/**
 * A course's name and the nicknames members call it (§ Course Names): the
 * name, then "Also called" as picked chips over a field where Enter adds
 * one. A set name is read-only to anyone but an admin, and only an admin
 * removes a nickname someone saved (`useBackworkCourseEdit`).
 */
export function useCourseNameDialog(
  courses: readonly BackworkCourse[],
  isAdmin: boolean,
  hold: string | null,
) {
  const edit = useBackworkCourseEdit(courses, isAdmin);
  const save = useSaveBackworkCourse();
  const { target, shown } = edit;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target || hold) return;
    const body = edit.body();
    if (!body) {
      toast({ line: BACKWORK_WORDS.nothingChanged });
      edit.close();
      return;
    }
    edit.setSaving(true);
    save.mutate(body, {
      onSuccess: () => {
        toast({
          line: BACKWORK_WORDS.savedCourse(target.label),
          track: "backwork-dialogs: saved course",
        });
        edit.close();
      },
      onError: (error) =>
        toast({
          line: toastLine(BACKWORK_WORDS.cantSaveCourse, errorCopy(error)),
        }),
      onSettled: () => edit.setSaving(false),
    });
  };

  const dialog = (
    <Dialog
      track="backwork-dialogs: name course"
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !edit.saving) edit.close();
      }}
      title={BACKWORK_WORDS.nameCourse(shown?.label ?? "")}
      line={BACKWORK_WORDS.nameCourseLine}
    >
      <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4">
        <div className="fr:flex fr:flex-col fr:gap-1.5">
          <Field label={BACKWORK_WORDS.courseName}>
            <TextField
              value={edit.name}
              onChange={(event) => edit.setName(event.target.value)}
              placeholder={BACKWORK_WORDS.courseNameHint}
              maxLength={MAX_COURSE_NAME_LENGTH}
              autoFocus={!edit.nameLocked}
              readOnly={edit.nameLocked}
              disabled={edit.saving}
            />
          </Field>
          {edit.nameLocked ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {edit.namedMeanwhile
                ? BACKWORK_WORDS.namedMeanwhile
                : BACKWORK_WORDS.nameLocked}
            </p>
          ) : null}
        </div>
        <div className="fr:flex fr:flex-col fr:gap-2">
          {edit.chips.length > 0 ? (
            <ul
              aria-label={BACKWORK_WORDS.nicknames}
              className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:p-0"
            >
              {edit.chips.map((chip) => (
                <li key={chip.key}>
                  {edit.removable(chip) ? (
                    <Chip
                      onRemove={() => edit.removeNickname(chip)}
                      removeLabel={BACKWORK_WORDS.removeNickname(chip.text)}
                    >
                      {chip.text}
                    </Chip>
                  ) : (
                    <Chip>{chip.text}</Chip>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <Field label={BACKWORK_WORDS.alsoCalled}>
            <TextField
              value={edit.draft}
              onChange={(event) => edit.setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                // Enter adds a chip; it never sends the form.
                event.preventDefault();
                if (edit.draft.trim()) edit.addDraft();
              }}
              placeholder={BACKWORK_WORDS.nicknameHint}
              maxLength={MAX_COURSE_NICKNAME_LENGTH}
              autoFocus={edit.nameLocked}
              disabled={edit.saving || edit.full}
            />
          </Field>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {BACKWORK_WORDS.numbersMatch}
          </p>
        </div>
        <div className="fr:flex fr:justify-end fr:gap-2">
          <Button
            type="button"
            size="small"
            onClick={edit.close}
            disabled={edit.saving}
          >
            {BACKWORK_WORDS.cancel}
          </Button>
          <Button
            type="submit"
            size="small"
            variant="main"
            pending={edit.saving}
            unmet={hold}
          >
            {BACKWORK_WORDS.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );

  return { open: edit.open, dialog };
}

/**
 * Rename a professor, or name a department (its code stays as filed; the
 * `PATCH` sets its full name). One field, as Resources' Rename asks it.
 */
export function TaxonomyRenameDialog({
  target,
  hold,
  onClose,
}: {
  target: TaxonomyTarget | null;
  hold: string | null;
  onClose: () => void;
}) {
  const department = target?.entity === "department";
  return (
    <Dialog
      track="backwork-dialogs: name department"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        target
          ? department
            ? BACKWORK_WORDS.nameDepartment(target.label)
            : BACKWORK_WORDS.renameProfessor(target.label)
          : ""
      }
      line={BACKWORK_WORDS.renameLine}
    >
      {target ? (
        <RenameForm
          key={`${target.entity}-${target.id}`}
          target={target}
          hold={hold}
          onClose={onClose}
        />
      ) : null}
    </Dialog>
  );
}

function RenameForm({
  target,
  hold,
  onClose,
}: {
  target: TaxonomyTarget;
  hold: string | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(target.current);
  const updateDepartment = useUpdateDepartment();
  const updateProfessor = useUpdateProfessor();
  const pending = updateDepartment.isPending || updateProfessor.isPending;
  const department = target.entity === "department";
  const trimmed = name.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (hold || !trimmed) return;
    if (trimmed === target.current) {
      onClose();
      return;
    }
    const done = {
      onSuccess: () => {
        toast({
          line: BACKWORK_WORDS.saved(trimmed),
          track: "backwork-dialogs: saved",
        });
        onClose();
      },
      onError: (error: unknown) =>
        toast({ line: toastLine(BACKWORK_WORDS.cantRename, errorCopy(error)) }),
    };
    if (department) {
      updateDepartment.mutate({ id: target.id, body: { name: trimmed } }, done);
    } else {
      updateProfessor.mutate({ id: target.id, body: { name: trimmed } }, done);
    }
  };

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4">
      <Field label={department ? BACKWORK_WORDS.fullName : BACKWORK_WORDS.name}>
        <TextField
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={
            department
              ? BACKWORK_WORDS.departmentHint
              : BACKWORK_WORDS.professorHint
          }
          maxLength={255}
          autoFocus
          disabled={pending}
        />
      </Field>
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button type="button" size="small" onClick={onClose} disabled={pending}>
          {BACKWORK_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          size="small"
          variant="main"
          pending={pending}
          unmet={hold}
          disabled={!trimmed}
        >
          {BACKWORK_WORDS.save}
        </Button>
      </div>
    </form>
  );
}

/**
 * Merge a professor or a department into another (§ Taxonomy Admin): every
 * file moves to the one picked, then this one is deleted. The pick is the
 * kit's `Picker`, which searches past eight.
 */
export function TaxonomyMergeDialog({
  target,
  departments,
  professors,
  hold,
  onClose,
}: {
  target: Omit<TaxonomyTarget, "current"> | null;
  departments: readonly BackworkDepartment[];
  professors: readonly BackworkProfessor[];
  hold: string | null;
  onClose: () => void;
}) {
  const [into, setInto] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState(target);
  // Each opening starts with nothing picked.
  if (shownFor !== target) {
    setShownFor(target);
    setInto(null);
  }
  const mergeDepartments = useMergeDepartments();
  const mergeProfessors = useMergeProfessors();
  const pending = mergeDepartments.isPending || mergeProfessors.isPending;
  const options =
    target?.entity === "department"
      ? departments
          .filter((d) => d.id !== target.id)
          .map((d) => ({
            value: d.id,
            label: d.name ? `${d.code} · ${d.name}` : d.code,
          }))
      : target?.entity === "professor"
        ? professors
            .filter((p) => p.id !== target.id)
            .map((p) => ({ value: p.id, label: p.name }))
        : [];

  const merge = () => {
    if (!target || !into || hold) return;
    const done = {
      onSuccess: (result: { reassigned: number }) => {
        toast({
          line: BACKWORK_WORDS.merged(target.label, result.reassigned),
          track: "backwork-dialogs: merged",
        });
        onClose();
      },
      onError: (error: unknown) =>
        toast({ line: toastLine(BACKWORK_WORDS.cantMerge, errorCopy(error)) }),
    };
    if (target.entity === "department") {
      mergeDepartments.mutate({ id: target.id, targetId: into }, done);
    } else {
      mergeProfessors.mutate({ id: target.id, targetId: into }, done);
    }
  };

  return (
    <Dialog
      track="backwork-dialogs: merge title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={target ? BACKWORK_WORDS.mergeTitle(target.label) : ""}
      line={BACKWORK_WORDS.mergeLine}
      actions={
        <>
          <Button size="small" onClick={onClose} disabled={pending}>
            {BACKWORK_WORDS.cancel}
          </Button>
          <Button
            size="small"
            variant="danger"
            pending={pending}
            unmet={hold}
            disabled={!into}
            onClick={merge}
          >
            {BACKWORK_WORDS.merge}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
        <span className="fr:text-label fr:text-text-muted">
          {BACKWORK_WORDS.mergeInto}
        </span>
        <Picker
          label={BACKWORK_WORDS.mergeInto}
          value={into}
          onChange={setInto}
          options={options}
          placeholder={BACKWORK_WORDS.mergeIntoHint}
        />
      </div>
    </Dialog>
  );
}

/** What the clean-up list's Delete names: a course, department or professor. */
export type DeleteTarget = {
  entity: "course" | "department" | "professor";
  id: string;
  label: string;
  /** How many of the library's files use it; a course's line says so. */
  files: number;
};

/**
 * Delete from the clean-up list (§ Course Names, § Taxonomy Admin): a
 * professor or a department no file uses, which the list offers only then
 * (the server still refuses one a draft uses, and its words are the toast),
 * or a course's name and nicknames, whose files keep their number.
 */
export function TaxonomyDeleteDialog({
  target,
  hold,
  onClose,
}: {
  target: DeleteTarget | null;
  hold: string | null;
  onClose: () => void;
}) {
  const deleteDepartment = useDeleteDepartment();
  const deleteProfessor = useDeleteProfessor();
  const deleteCourse = useDeleteBackworkCourse();
  const pending =
    deleteDepartment.isPending ||
    deleteProfessor.isPending ||
    deleteCourse.isPending;
  const remove = () => {
    if (!target || hold) return;
    const done = {
      onSuccess: () => {
        toast({
          line:
            target.entity === "course"
              ? BACKWORK_WORDS.deletedCourseName(target.label)
              : BACKWORK_WORDS.deletedEntry(target.label),
          track: "backwork-dialogs: deleted course name",
        });
        onClose();
      },
      onError: (error: unknown) =>
        toast({ line: toastLine(BACKWORK_WORDS.cantDelete, errorCopy(error)) }),
    };
    if (target.entity === "department")
      deleteDepartment.mutate(target.id, done);
    else if (target.entity === "course") deleteCourse.mutate(target.id, done);
    else deleteProfessor.mutate(target.id, done);
  };
  return (
    <Dialog
      track="backwork-dialogs: delete entry"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={target ? BACKWORK_WORDS.deleteEntry(target.label) : ""}
      line={
        target?.entity === "course"
          ? BACKWORK_WORDS.deleteCourseLine(target.label, target.files)
          : BACKWORK_WORDS.deleteEntryLine
      }
      actions={
        <>
          <Button size="small" onClick={onClose} disabled={pending}>
            {BACKWORK_WORDS.cancel}
          </Button>
          <Button
            size="small"
            variant="danger"
            pending={pending}
            unmet={hold}
            onClick={remove}
          >
            {BACKWORK_WORDS.delete}
          </Button>
        </>
      }
    />
  );
}
