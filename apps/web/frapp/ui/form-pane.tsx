"use client";

import {
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "./cn";
import {
  useFailureToast,
  type ActionFailure,
} from "@repo/ui/web/failure-toast";
import { Pane, PaneBody } from "./pane";
import { PaneHeader } from "./pane-header";
import { Group } from "@repo/ui/web/group";
import {
  DraftRestored,
  type useUnsavedGuard,
} from "@repo/ui/web/unsaved-guard";

/**
 * A create form in a pane (frapp-ui.md § Create forms): the header with its
 * title, its one main button and its X, then the borderless title and the rows,
 * each opening its picker in place. Chat's plus docks it beside the
 * conversation; Calendar opens New event, Edit and New task in its own place
 * (R15Calendar, #7008).
 */

/** The borderless title's look, for one that grows (New suggestion's). */
export const FORM_TITLE_CLASS =
  "fr:w-full fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-title fr:font-semibold fr:text-text fr:outline-none fr:placeholder:text-text-faint";

/** The borderless title: the form's first and largest field. */
export function FormTitle({
  className,
  ...props
}: Omit<ComponentPropsWithRef<"input">, "size">) {
  return <input {...props} className={cn(FORM_TITLE_CLASS, className)} />;
}

/** Puts the cursor in the form's title as it opens. */
export function useFocusFirst<T extends HTMLElement = HTMLInputElement>(
  /** `false` for a form opened to change something already written (#7976). */
  focus = true,
) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
    // Once, as the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

/**
 * One property row: its name, then its value's control, with
 * what is wrong with it under, when something is.
 */
export function PropertyRow({
  label,
  stacked = false,
  folds = false,
  problem,
  labelId,
  children,
}: {
  label: string;
  /** A row whose value is a list (a poll's options) puts it under its name. */
  stacked?: boolean;
  /**
   * A row whose value is several things puts them under its name in a phone's
   * window, where beside it each would be cut to a few letters.
   */
  folds?: boolean;
  problem?: string | null;
  /** For a control that names itself by the row's name. */
  labelId?: string;
  children: ReactNode;
}) {
  return (
    <div className="fr:@container fr:border-t fr:border-line fr:first:border-t-0">
      <div
        className={
          stacked
            ? "fr:flex fr:flex-col fr:gap-2 fr:px-4 fr:py-3"
            : cn(
                "fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:px-4 fr:py-2",
                folds
                  ? "fr:@max-property-fold:flex-col fr:@max-property-fold:items-stretch fr:@max-property-fold:gap-2 fr:@max-property-fold:py-3"
                  : // One value goes under its name only when it doesn't fit
                    // beside it in a phone's window (#9000).
                    "fr:max-rail:flex-wrap fr:max-rail:gap-y-1.5",
              )
        }
      >
        <span
          id={labelId}
          className="fr:shrink-0 fr:text-label fr:text-text-muted"
        >
          {label}
        </span>
        <div
          className={cn(
            "fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-1.5",
            stacked ? "fr:flex-col fr:items-stretch" : "fr:justify-end",
            folds
              ? "fr:@max-property-fold:justify-start"
              : !stacked && "fr:max-rail:justify-start",
          )}
        >
          {children}
        </div>
      </div>
      {problem ? (
        <p
          role="alert"
          className="fr:m-0 fr:px-4 fr:pb-2 fr:text-meta fr:text-bad"
        >
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The frame every form shares. `children` are its rows, in one group;
 * `after` sits under the group (details, More options).
 */
export function FormPane({
  heading,
  actionLabel,
  track = "Form submit",
  unmet,
  pending,
  onAction,
  onClose,
  back,
  restored,
  onDiscard,
  failure,
  title,
  children,
  after,
  guard,
  width,
  inCard = false,
}: {
  heading: string;
  /** The main button's words: "Create poll", "Give", "Save". */
  actionLabel: string;
  /**
   * The main button's recorded name (#8313). Its words are often built
   * ("Give Sam a task"), so they are never the name.
   */
  track?: string;
  /** Why it can't be pressed yet, or `null`. */
  unmet: string | null;
  pending: boolean;
  onAction: () => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  restored: boolean;
  onDiscard: () => void;
  /** Why the last press of the main button failed, said in an error toast. */
  failure: ActionFailure | null;
  title: ReactNode;
  /** Its property rows. A form of words alone (New suggestion) has none. */
  children?: ReactNode;
  after?: ReactNode;
  guard: ReturnType<typeof useUnsavedGuard>;
  /** Beside a conversation it is the side pane; in Calendar, the page. */
  width?: "side" | "fill";
  /**
   * Grown in place inside a card (an Ask card's Edit, R15Ask "Editing a
   * card in place"): no pane and no X. The heading is a quiet word over the
   * title, and the main button and Cancel sit under the rows, where the
   * card's own buttons were.
   */
  inCard?: boolean;
}) {
  const reasonId = useId();
  useFailureToast(failure, {
    track: `${track}: failed`,
    retry: () => {
      if (!unmet && !pending) onAction();
    },
  });
  if (inCard) {
    return (
      <section aria-label={heading} className="fr:flex fr:flex-col fr:gap-4">
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{heading}</p>
        {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
        {title}
        <Group>{children}</Group>
        {after}
        <div className="fr:flex fr:items-center fr:gap-2">
          <Button
            label={actionLabel}
            track={track}
            variant="main"
            unmet={unmet}
            pending={pending}
            aria-describedby={unmet ? reasonId : undefined}
            onClick={onAction}
          />
          <Button
            label={CONTROL_WORDS.cancel}
            onClick={() => guard.attempt(onClose)}
          />
        </div>
        <span id={reasonId} hidden>
          {unmet}
        </span>
        {guard.dialog}
      </section>
    );
  }
  return (
    <Pane width={width ?? (back ? "fill" : "side")} aria-label={heading}>
      <PaneHeader
        title={heading}
        back={back}
        action={
          <Button
            label={actionLabel}
            track={track}
            variant="main"
            size="small"
            unmet={unmet}
            pending={pending}
            aria-describedby={unmet ? reasonId : undefined}
            onClick={onAction}
          />
        }
        onClose={() => guard.attempt(onClose)}
        compact
      />
      <PaneBody className="fr:gap-4">
        {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
        {title}
        {children ? <Group>{children}</Group> : null}
        {after}
      </PaneBody>
      {/* The main button's reason, read with it whether or not its word shows. */}
      <span id={reasonId} hidden>
        {unmet}
      </span>
      {guard.dialog}
    </Pane>
  );
}
