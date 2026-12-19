"use client";

import { useMemo, useState, type ReactNode } from "react";
import type {
  FrappRole,
  MatchKind,
  RoleChoice,
  RoleIssue,
} from "@repo/hooks/discord-import/role-matching";
import {
  asNewRole,
  pileRowsShown,
  problemsByRole,
  readsLabel,
  roleCounts,
  rolePiles,
  ROLE_STEP_WORDS as WORDS,
  type PileKey,
  type RoleStepLock,
} from "@repo/hooks/discord-import/role-piles";
import type { StagedRole } from "@repo/hooks/discord-import/staged";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { TextField } from "../../ui/field";
import { IconButton } from "../../ui/icon-button";
import { Picker, type PickerOption } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard } from "../../ui/states";
import { S } from "../../ui/symbol";

export type { RoleStepLock } from "@repo/hooks/discord-import/role-piles";

const NEW = "__new__";
const IGNORE = "__ignore__";

const LINE_CLASS = "fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted";

/**
 * Which Frapp role each Discord role becomes (#2818), asked before the
 * channels because a private channel's default ("Same as Discord") is read
 * through it. The new look of `components/discord-import/role-mapping-step.tsx`.
 *
 * A server can have a hundred roles, so they sit in three piles by what they
 * do, fixed by each role's starting answer so a row never jumps pile while
 * it is being changed (`rolePiles`):
 *
 * - **Open private channels**: no match, and it could read a private
 *   channel. These decide who reads what, so the pile starts open, most
 *   channels first, with Create all and Skip all.
 * - **Match your roles**: a same-name or close match. Folded, with the close
 *   matches counted, since "Recording Secretary" → Secretary is a guess.
 * - **Open no private channel**: no match and nothing gated. Folded, with
 *   Create all and Skip all.
 *
 * Each role is one row with its answer in a picker; ticked rows get one bar
 * to act on all of them. **It never puts anyone into a role**: imported
 * authors are names on messages, not accounts, and people are added to roles
 * by hand in Settings › Roles.
 */
export function RoleMappingStep({
  roles,
  choices,
  matches,
  startingMatches = matches,
  privateReads,
  frappRoles,
  issues,
  lock,
  onChange,
}: {
  roles: StagedRole[];
  /** Every role's answer, defaults included. */
  choices: Record<string, RoleChoice>;
  /** Why an untouched answer is what it is. */
  matches: Record<string, MatchKind>;
  /** Each role's match before any edit: decides its pile, so rows stay put. */
  startingMatches?: Record<string, MatchKind>;
  privateReads: ReadonlyMap<string, number>;
  frappRoles: FrappRole[];
  issues: RoleIssue[];
  /** Set when every role is held on Skip, and why. */
  lock: RoleStepLock | null;
  onChange: (roleId: string, next: RoleChoice) => void;
}) {
  const problems = useMemo(() => problemsByRole(issues), [issues]);
  const piles = useMemo(
    () => rolePiles(roles, privateReads, startingMatches),
    [roles, privateReads, startingMatches],
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const disabled = lock !== null;
  const counts = roleCounts(roles, choices);

  const setMany = (
    targets: readonly StagedRole[],
    next: (role: StagedRole) => RoleChoice,
  ) => {
    for (const role of targets) onChange(role.roleId, next(role));
  };
  const asNew = (role: StagedRole) => asNewRole(role, choices[role.roleId]);
  const asSkip = (): RoleChoice => ({ action: "ignore" });
  const toggle = (roleId: string) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(roleId)) next.delete(roleId);
      else next.add(roleId);
      return next;
    });
  const selectedRoles = roles.filter((role) => selected.has(role.roleId));
  const actOnSelected = (next: (role: StagedRole) => RoleChoice) => {
    setMany(selectedRoles, next);
    setSelected(new Set());
  };

  const rowFor = (role: StagedRole) => (
    <RoleRow
      key={role.roleId}
      role={role}
      choice={choices[role.roleId] ?? { action: "ignore" }}
      match={matches[role.roleId] ?? null}
      reads={privateReads.get(role.roleId) ?? 0}
      frappRoles={frappRoles}
      problems={problems.get(role.roleId) ?? []}
      disabled={disabled}
      selected={selected.has(role.roleId)}
      onSelect={() => toggle(role.roleId)}
      onChange={(next) => onChange(role.roleId, next)}
    />
  );
  const bulkFor = (pile: StagedRole[]) =>
    disabled
      ? null
      : {
          onCreate: () => setMany(pile, asNew),
          onSkip: () => setMany(pile, asSkip),
        };
  const flagged = (pile: StagedRole[]) =>
    pile.some((role) => problems.has(role.roleId));
  const closeMatches = piles.matched.filter(
    (role) => startingMatches[role.roleId] === "close",
  ).length;

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <p className={LINE_CLASS}>{WORDS.intro}</p>

      {lock?.reason === "permission" ? (
        <p className={LINE_CLASS}>{WORDS.lockPermission}</p>
      ) : null}
      {lock?.reason === "unavailable" ? (
        <ErrorCard
          body={WORDS.lockUnavailable}
          onRetry={lock.retry}
          retryLabel={WORDS.retry}
        />
      ) : null}

      {roles.length === 0 ? (
        <Group>
          <EmptyLine>{WORDS.noRoles}</EmptyLine>
        </Group>
      ) : (
        <>
          <p className="fr:m-0 fr:flex fr:flex-wrap fr:gap-x-4 fr:gap-y-1 fr:px-1 fr:text-meta fr:text-text-muted">
            <span>
              <span className="fr:font-semibold fr:text-text">
                {counts.existing}
              </span>{" "}
              matched
            </span>
            <span>
              <span className="fr:font-semibold fr:text-text">
                {counts.new}
              </span>{" "}
              new roles
            </span>
            <span>
              <span className="fr:font-semibold fr:text-text">
                {counts.ignore}
              </span>{" "}
              skipped
            </span>
          </p>

          {piles.access.length > 0 ? (
            <Pile
              pileKey="access"
              title={WORDS.pileAccess}
              meta={WORDS.accessMeta(piles.access.length)}
              defaultOpen
              forceOpen={flagged(piles.access)}
              roles={piles.access}
              problems={problems}
              rowFor={rowFor}
              bulk={bulkFor(piles.access)}
            />
          ) : null}
          {piles.matched.length > 0 ? (
            <Pile
              pileKey="matched"
              title={WORDS.pileMatched}
              meta={WORDS.matchedMeta(piles.matched.length, closeMatches)}
              forceOpen={flagged(piles.matched)}
              roles={piles.matched}
              problems={problems}
              rowFor={rowFor}
              bulk={null}
            />
          ) : null}
          {piles.none.length > 0 ? (
            <Pile
              pileKey="none"
              title={WORDS.pileNone}
              meta={`${piles.none.length}`}
              forceOpen={flagged(piles.none)}
              roles={piles.none}
              problems={problems}
              rowFor={rowFor}
              bulk={bulkFor(piles.none)}
            />
          ) : null}

          {selectedRoles.length > 0 && !disabled ? (
            <SelectionBar
              count={selectedRoles.length}
              frappRoles={frappRoles}
              onCreate={() => actOnSelected(asNew)}
              onSkip={() => actOnSelected(asSkip)}
              onMap={(roleId) =>
                actOnSelected(() => ({ action: "existing", roleId }))
              }
              onClear={() => setSelected(new Set())}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/** One pile: a folding header with its count and bulk actions, then its rows. */
function Pile({
  pileKey,
  title,
  meta,
  defaultOpen = false,
  forceOpen,
  roles,
  problems,
  rowFor,
  bulk,
}: {
  pileKey: PileKey;
  title: string;
  meta: string;
  defaultOpen?: boolean;
  /** A row in it has a problem: it opens, so the problem is on screen. */
  forceOpen: boolean;
  roles: StagedRole[];
  problems: ReadonlyMap<string, readonly string[]>;
  rowFor: (role: StagedRole) => ReactNode;
  bulk: { onCreate: () => void; onSkip: () => void } | null;
}) {
  const [opened, setOpened] = useState<boolean | null>(null);
  const [all, setAll] = useState(false);
  // A problem keeps the pile open and its row on screen, past the limit too:
  // Continue waits on it, and a hidden reason is no reason.
  const open = forceOpen || (opened ?? defaultOpen);
  const shown = pileRowsShown(roles, problems, all);
  return (
    <section
      aria-label={title}
      data-pile={pileKey}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={title}
        count={meta}
        folded={!open}
        onFoldedChange={(folded) => setOpened(!folded)}
        action={
          bulk ? (
            <span className="fr:flex fr:gap-3">
              <LinkButton
                size="meta"
                onClick={bulk.onCreate}
                aria-label={WORDS.createPile(title)}
              >
                {WORDS.createAll}
              </LinkButton>
              <LinkButton
                size="meta"
                onClick={bulk.onSkip}
                aria-label={WORDS.skipPile(title)}
              >
                {WORDS.skipAll}
              </LinkButton>
            </span>
          ) : undefined
        }
      />
      {open ? (
        <>
          <Group aria-label={title}>{shown.map(rowFor)}</Group>
          {all || shown.length < roles.length ? (
            <LinkButton
              track="roles-step: show fewer"
              size="meta"
              className="fr:self-start fr:px-1"
              onClick={() => setAll(!all)}
            >
              {all
                ? WORDS.showFewer
                : WORDS.showMore(roles.length - shown.length)}
            </LinkButton>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/**
 * One Discord role: ticked for the bar, its name and facts, and what it
 * becomes. A new role's name opens under it on request, or by itself when
 * the name is a problem, and the problem is said there.
 */
function RoleRow({
  role,
  choice,
  match,
  reads,
  frappRoles,
  problems,
  disabled,
  selected,
  onSelect,
  onChange,
}: {
  role: StagedRole;
  choice: RoleChoice;
  match: MatchKind;
  reads: number;
  frappRoles: FrappRole[];
  problems: readonly string[];
  disabled: boolean;
  selected: boolean;
  onSelect: () => void;
  onChange: (next: RoleChoice) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const isNew = choice.action === "new";
  const showName = isNew && (renaming || problems.length > 0);
  const newName = isNew ? choice.name : "";
  const renamed = isNew && newName.trim() !== role.roleName.trim();
  const value =
    choice.action === "existing" ? choice.roleId : isNew ? NEW : IGNORE;
  const options: PickerOption<string>[] = [
    { value: NEW, label: WORDS.newRole },
    { value: IGNORE, label: WORDS.skip },
    ...frappRoles.map((frappRole) => ({
      value: frappRole.id,
      label: frappRole.name,
    })),
  ];
  const meta = [
    match === "close" ? WORDS.closeMatch : null,
    renamed ? WORDS.renamedAs(newName.trim()) : null,
    readsLabel(reads),
  ]
    .filter(Boolean)
    .join(" · ");
  const problemId = `role-${role.roleId}-problem`;

  return (
    <>
      <Row
        lead={
          <Checkbox
            checked={selected}
            disabled={disabled}
            onCheckedChange={onSelect}
          >
            <span className="fr:sr-only">{WORDS.select(role.roleName)}</span>
          </Checkbox>
        }
        title={role.roleName}
        meta={meta}
        trailing={
          <>
            {isNew && !disabled ? (
              <IconButton
                size="small"
                label={WORDS.rename(role.roleName)}
                word={CONTROL_WORDS.rename}
                aria-expanded={showName}
                onClick={() => setRenaming(!renaming)}
              >
                <S.edit aria-hidden="true" />
              </IconButton>
            ) : null}
            <Picker
              label={WORDS.becomes(role.roleName)}
              value={value}
              disabled={disabled}
              align="end"
              options={options}
              onChange={(next) => {
                if (next === NEW) {
                  onChange({ action: "new", name: role.roleName.trim() });
                } else if (next === IGNORE) {
                  onChange({ action: "ignore" });
                } else {
                  onChange({ action: "existing", roleId: next });
                }
              }}
            />
          </>
        }
      />
      {showName || problems.length > 0 ? (
        <div
          role="listitem"
          className="fr:flex fr:flex-col fr:gap-2 fr:border-t fr:border-line fr:px-control-inset fr:py-2"
        >
          {showName ? (
            <TextField
              size="base"
              aria-label={WORDS.newName(role.roleName)}
              aria-invalid={problems.length > 0 ? true : undefined}
              aria-describedby={problems.length > 0 ? problemId : undefined}
              value={newName}
              disabled={disabled}
              onChange={(event) =>
                onChange({ action: "new", name: event.target.value })
              }
            />
          ) : null}
          {problems.length > 0 ? (
            <div id={problemId}>
              {problems.map((problem) => (
                <p key={problem} className="fr:m-0 fr:text-meta fr:text-bad">
                  {problem}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/** One bar for every ticked row, pinned to the bottom while any is ticked. */
function SelectionBar({
  count,
  frappRoles,
  onCreate,
  onSkip,
  onMap,
  onClear,
}: {
  count: number;
  frappRoles: FrappRole[];
  onCreate: () => void;
  onSkip: () => void;
  onMap: (roleId: string) => void;
  onClear: () => void;
}) {
  return (
    <div
      role="region"
      aria-label={WORDS.selectedRegion}
      className="fr:sticky fr:bottom-4 fr:z-sticky fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-float fr:py-1 fr:pr-1 fr:pl-3.5 fr:shadow-bar"
    >
      <span className="fr:text-label fr:font-semibold fr:text-text">
        {WORDS.selected(count)}
      </span>
      <span className="fr:flex-1" />
      <Button size="small" onClick={onCreate}>
        {WORDS.createSelected}
      </Button>
      {frappRoles.length > 0 ? (
        // Always reads "Map to…": a pick acts on the rows and clears the
        // selection, which unmounts this bar.
        <Picker
          label={WORDS.mapSelected}
          value={null}
          placeholder={WORDS.mapTo}
          align="end"
          options={frappRoles.map((frappRole) => ({
            value: frappRole.id,
            label: frappRole.name,
          }))}
          onChange={onMap}
        />
      ) : null}
      <Button size="small" onClick={onSkip}>
        {WORDS.skip}
      </Button>
      <Button size="small" onClick={onClear}>
        {WORDS.clear}
      </Button>
    </div>
  );
}
