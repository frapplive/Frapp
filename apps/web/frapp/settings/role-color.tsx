"use client";

import {
  useId,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { hsvToHex, type Hsv } from "@repo/color";
import { useChapterRoleColors } from "@repo/hooks";
import { ROLES_PAGE_WORDS } from "@repo/hooks/roles-page";
import { useRoleColorPicker } from "@repo/hooks/use-role-view";
import {
  ROLE_COLOR_HUE_STOPS,
  ROLE_COLOR_PICKER_COPY,
  roleColorLabel,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { Field, TextField } from "@repo/ui/web/field";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { PickerPill } from "@repo/ui/web/picker-pill";
import { Popover } from "@repo/ui/web/popover";
import { Symbol } from "@repo/ui/web/symbol";
import { RoleDot } from "@repo/ui/web/role-dot";

/**
 * A role's color, picked on its own card: No color and Custom, then the
 * thirty readable swatches by hue and the chapter's own colours (the role
 * colour control's set, `ROLE_COLOR_SWATCHES`). A swatch saves at once;
 * Custom's square, hue bar and hex field show the colour as it's set and
 * save it once, when the chooser closes (`useRoleColorPicker`).
 */
export function RoleColorPicker({
  value,
  disabled,
  onPick,
}: {
  value: string | null;
  disabled: boolean;
  onPick: (color: string | null) => void;
}) {
  const picker = useRoleColorPicker(value, onPick, useChapterRoleColors());
  const { open, setOpen, swatches, pick, same, shown, custom } = picker;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      label={ROLES_PAGE_WORDS.color}
      trigger={
        <PickerPill
          label={ROLES_PAGE_WORDS.color}
          shown={roleColorLabel(value)}
          disabled={disabled}
        />
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-2">
        <div className="fr:flex fr:flex-col">
          <ColorTile
            pressed={shown === null}
            lead={
              <Symbol
                name="block"
                size="small"
                className="fr:text-text-muted"
              />
            }
            onClick={() => pick(null)}
          >
            {ROLE_COLOR_PICKER_COPY.none}
          </ColorTile>
          <ColorTile
            pressed={picker.customPressed}
            expanded={custom.open}
            lead={
              picker.customPressed ? (
                <RoleDot color={shown} />
              ) : (
                <Symbol
                  name="customTint"
                  size="small"
                  className="fr:text-text-muted"
                />
              )
            }
            onClick={custom.toggle}
          >
            {ROLE_COLOR_PICKER_COPY.custom}
          </ColorTile>
        </div>
        {custom.open ? <CustomColor custom={custom} /> : null}
        <div
          role="group"
          aria-label={ROLES_PAGE_WORDS.color}
          className="fr:grid fr:grid-cols-10 fr:gap-1.5"
        >
          {swatches.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              aria-label={swatch.label}
              aria-pressed={same(swatch.hex)}
              onClick={() => pick(swatch.hex)}
              className={cn(
                "fr:aspect-square fr:cursor-pointer fr:rounded-full fr:border-2 fr:p-0",
                same(swatch.hex) ? "fr:border-text" : "fr:border-transparent",
                FOCUS_CLASS,
              )}
              style={{ backgroundColor: swatch.hex }}
            />
          ))}
        </div>
      </div>
    </Popover>
  );
}

/** No color or Custom: a short row at the chooser's head, held when it's the colour. */
function ColorTile({
  pressed,
  expanded,
  lead,
  onClick,
  children,
}: {
  pressed: boolean;
  expanded?: boolean;
  lead: ReactNode;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        "fr:flex fr:h-control-small fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2 fr:text-label fr:text-text fr:hover:bg-fill-hover",
        pressed && "fr:bg-held",
        FOCUS_CLASS,
      )}
    >
      {lead}
      {children}
    </button>
  );
}

type CustomState = ReturnType<typeof useRoleColorPicker>["custom"];

/** The hue bar's track: pure hues every 60 degrees, as every HSV picker draws it. */
const HUE_TRACK = `linear-gradient(to right, ${ROLE_COLOR_HUE_STOPS.map((h) =>
  hsvToHex({ h, s: 1, v: 1 }),
).join(", ")})`;

/** The square's two ends: no saturation at full brightness, and no brightness. */
const SQUARE_LIGHT = hsvToHex({ h: 0, s: 0, v: 1 });
const SQUARE_DARK = hsvToHex({ h: 0, s: 0, v: 0 });

const KEY_STEP = 0.02;
const KEY_STEP_BIG = 0.1;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Custom: the square picks saturation (across) and brightness (up) for the
 * hue the bar sets, the way Discord's, Figma's and iOS's pickers draw it,
 * and the hex field takes an exact brand colour on Enter or on leaving it.
 * The line under the field says when the colour was made lighter or moved
 * off red or gold.
 */
function CustomColor({ custom }: { custom: CustomState }) {
  const { hsv, move } = custom;
  const noteId = useId();
  const noteHidden = custom.hexInvalid || !custom.note;
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const percent = (n: number) => Math.round(n * 100);
  const square = useDrag(({ x, y }) => move({ ...hsv, s: x, v: 1 - y }));
  const bar = useDrag(({ x }) => move({ ...hsv, h: Math.min(x * 360, 359) }));

  const squareKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? KEY_STEP_BIG : KEY_STEP;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: clamp(hsv.s - step) },
      ArrowRight: { s: clamp(hsv.s + step) },
      ArrowUp: { v: clamp(hsv.v + step) },
      ArrowDown: { v: clamp(hsv.v - step) },
    };
    const change = moves[event.key];
    if (!change) return;
    event.preventDefault();
    move({ ...hsv, ...change });
  };
  const barKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 1;
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? step
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? -step
          : 0;
    if (!delta) return;
    event.preventDefault();
    move({ ...hsv, h: (hsv.h + delta + 360) % 360 });
  };

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <div
        role="slider"
        tabIndex={0}
        aria-label={ROLE_COLOR_PICKER_COPY.square}
        aria-describedby={noteId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent(hsv.s)}
        aria-valuetext={`Saturation ${percent(hsv.s)}%, brightness ${percent(hsv.v)}%`}
        onKeyDown={squareKeys}
        {...square}
        className={cn(
          "fr:relative fr:aspect-3/2 fr:w-full fr:cursor-crosshair fr:touch-none fr:rounded-tile",
          FOCUS_CLASS,
        )}
        // The hue is the member's pick, so the square paints it as a raw
        // gradient: white to that hue across, clear to black upward.
        style={{
          backgroundImage: `linear-gradient(to top, ${SQUARE_DARK}, transparent), linear-gradient(to right, ${SQUARE_LIGHT}, ${pure})`,
        }}
      >
        <Thumb
          hex={hsvToHex(hsv)}
          left={`${hsv.s * 100}%`}
          top={`${(1 - hsv.v) * 100}%`}
        />
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={ROLE_COLOR_PICKER_COPY.hue}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={`${Math.round(hsv.h)} degrees`}
        onKeyDown={barKeys}
        {...bar}
        className={cn(
          "fr:relative fr:h-3 fr:w-full fr:cursor-pointer fr:touch-none fr:rounded-full",
          FOCUS_CLASS,
        )}
        style={{ backgroundImage: HUE_TRACK }}
      >
        <Thumb hex={pure} left={`${(hsv.h / 360) * 100}%`} top="50%" />
      </div>
      <Field
        label={ROLE_COLOR_PICKER_COPY.hex}
        error={custom.hexInvalid ? custom.note : null}
      >
        <div className="fr:[&_input]:uppercase">
          <TextField
            size="base"
            value={custom.hexText}
            spellCheck={false}
            autoComplete="off"
            aria-describedby={noteId}
            onChange={(event) => custom.setHexText(event.target.value)}
            onBlur={custom.commitHex}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                custom.commitHex();
              }
            }}
          />
        </div>
      </Field>
      <p
        id={noteId}
        aria-live="polite"
        className={cn(
          "fr:m-0 fr:text-meta fr:text-text-muted",
          noteHidden && "fr:sr-only",
        )}
      >
        {custom.hexInvalid ? null : custom.note}
      </p>
    </div>
  );
}

/** A square's or a bar's thumb, in the colour it sits on. */
function Thumb({ hex, left, top }: { hex: string; left: string; top: string }) {
  return (
    <span
      aria-hidden="true"
      className="fr:pointer-events-none fr:absolute fr:size-icon-small fr:-translate-x-1/2 fr:-translate-y-1/2 fr:rounded-full fr:border-2 fr:border-text fr:shadow-float"
      style={{ left, top, backgroundColor: hex }}
    />
  );
}

/** Where a pointer sits inside an element, as 0 to 1 across and down. */
function pointerFraction(event: PointerEvent<HTMLElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    x: clamp((event.clientX - box.left) / Math.max(box.width, 1)),
    y: clamp((event.clientY - box.top) / Math.max(box.height, 1)),
  };
}

/** Pointer handlers that follow a press and a drag, captured so a drag can leave the box. */
function useDrag(onAt: (at: { x: number; y: number }) => void) {
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.currentTarget.focus();
      onAt(pointerFraction(event));
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        onAt(pointerFraction(event));
      }
    },
  };
}
