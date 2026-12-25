"use client";

import { createContext, useContext, useRef } from "react";
import { NARROW, useMeasured } from "../building/measured";
import { PipeDrawing, type Pipe, type Point } from "../building/pipes";

type PipedRoom = "meeting" | "tasks";
type Pipes = Record<PipedRoom, Pipe[]>;

const NO_PIPES: Pipes = { meeting: [], tasks: [] };
const PipesContext = createContext(NO_PIPES);

/**
 * Works the pipes out from where the words and the pictures really are. Each
 * end is an element marked `data-pipe`, and each room's layer one marked
 * `data-pipes`.
 */
function measure(floors: HTMLElement): Pipes | null {
  const find = (selector: string) => floors.querySelector(selector);
  const box = (name: string) =>
    find(`[data-pipe="${name}"]`)?.getBoundingClientRect();
  // The end of a sentence that may wrap: its last line.
  const lastLine = (name: string) =>
    [...(find(`[data-pipe="${name}"]`)?.getClientRects() ?? [])].at(-1);

  const upstairs = find('[data-pipes="meeting"]')?.getBoundingClientRect();
  const downstairs = find('[data-pipes="tasks"]')?.getBoundingClientRect();
  const monitor = box("monitor");
  const recorder = box("recorder");
  const minutes = box("minutes");
  if (!upstairs?.width || !downstairs || !monitor || !recorder || !minutes)
    return null;

  const narrow = window.matchMedia(NARROW).matches;
  const bend = narrow ? 7 : 16;
  const pipes: Pipes = { meeting: [], tasks: [] };

  // What people said they'd do: from the screen, down the right edge, to who has it.
  const margin = upstairs.right - monitor.right;
  const middle = narrow
    ? upstairs.right - 11
    : monitor.right + Math.min(34, margin / 2);
  const apart = narrow ? 7 : Math.min(16, margin / 3);
  for (const [task, side] of [
    ["buses", 1],
    ["route", -1],
  ] as const) {
    const said = lastLine(`${task}-said`);
    const card = box(`${task}-task`);
    if (!said || !card) continue;
    const x = middle + (side * apart) / 2;
    const down = x - upstairs.left;
    const from: Point = [
      said.right - upstairs.left,
      said.bottom + 2.5 - upstairs.top,
    ];
    pipes.meeting.push({
      path: `M${from[0]} ${from[1]}H${down - bend}Q${down} ${from[1]} ${down} ${from[1] + bend}V${upstairs.height}`,
      ends: [from],
    });
    const across = x - downstairs.left;
    const to: Point = [card.left - downstairs.left, card.top - downstairs.top];
    pipes.tasks.push({
      path: `M${across} -16V${to[1] - bend}Q${across} ${to[1]} ${across - bend} ${to[1]}H${to[0]}`,
      ends: [to],
    });
  }

  // The sound: from the recorder to the screen it gets written up on.
  if (narrow) {
    const x = recorder.left + recorder.width * 0.87 - upstairs.left;
    const from: Point = [x, recorder.bottom - upstairs.top];
    const to: Point = [x, minutes.top - upstairs.top - 14];
    pipes.meeting.push({ path: `M${x} ${from[1]}V${to[1]}`, ends: [from, to] });
  } else {
    const from: Point = [
      recorder.right - upstairs.left,
      recorder.top + recorder.height / 2 - upstairs.top,
    ];
    const to: Point = [
      Math.max(
        minutes.left - upstairs.left + minutes.width * 0.1,
        from[0] + 44,
      ),
      minutes.bottom - upstairs.top + 14,
    ];
    const curve = Math.max(4, Math.min(16, from[1] - to[1] - 4));
    pipes.meeting.push({
      path: `M${from[0]} ${from[1]}H${to[0] - curve}Q${to[0]} ${from[1]} ${to[0]} ${from[1] - curve}V${to[1]}`,
      ends: [from, to],
    });
  }
  return pipes;
}

/** The two floors the pipes run between: the meeting room and the office under it. */
export function TaskPipes({ children }: { children: React.ReactNode }) {
  const floors = useRef<HTMLDivElement>(null);
  // Any change of width or of the text's height changes the size of the floors.
  const pipes = useMeasured(floors, measure, NO_PIPES);
  return (
    <PipesContext value={pipes}>
      <div ref={floors}>{children}</div>
    </PipesContext>
  );
}

/** The part of the pipes that runs through one room. */
export function PipeLayer({ room }: { room: PipedRoom }) {
  return (
    <PipeDrawing pipes={useContext(PipesContext)[room]} data-pipes={room} />
  );
}
