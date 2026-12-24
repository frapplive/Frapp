import type { HouseCommand, HouseFrame, HouseView } from "./view";

type HouseSend = (commands: HouseCommand[]) => void;

/**
 * An app's end of the drawing. It keeps the last of everything it was told to
 * show, so a drawing that has just opened, for the first time or after a phone
 * closed it to free memory, is told all of it at once.
 */
export class HouseLink {
  private send: HouseSend | null = null;
  private view: HouseView | null = null;
  private frame: HouseFrame | null = null;
  private reduced = false;
  private paused = false;

  show(view: HouseView): void {
    this.view = view;
    this.say({ type: "view", view });
  }

  leaveFree(frame: HouseFrame): void {
    this.frame = frame;
    this.say({ type: "frame", frame });
  }

  move(reduced: boolean): void {
    this.reduced = reduced;
    this.say({ type: "motion", reduced });
  }

  pause(paused: boolean): void {
    this.paused = paused;
    this.say({ type: "pause", paused });
  }

  /** A tap during the walk: be there now. */
  finish(): void {
    this.say({ type: "finish" });
  }

  /**
   * The drawing is there, and `send` reaches it. The frame goes before the
   * view, so nothing is drawn in the wrong place first.
   */
  opened(send: HouseSend): void {
    this.send = send;
    const { reduced, paused, frame, view } = this;
    const all: HouseCommand[] = [
      { type: "motion", reduced },
      { type: "pause", paused },
    ];
    if (frame) all.push({ type: "frame", frame });
    if (view) all.push({ type: "view", view });
    send(all);
  }

  /** The drawing is gone, and the next one has yet to open. */
  closed(): void {
    this.send = null;
  }

  private say(command: HouseCommand): void {
    this.send?.([command]);
  }
}
