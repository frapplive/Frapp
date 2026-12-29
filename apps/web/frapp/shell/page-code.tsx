"use client";

import { Suspense, use, useState, type ComponentType } from "react";
import { FrappLoading } from "./system-pages";

/** A page's code: `warm` fetches it ahead, `Draw` draws it. */
export type View<Props> = {
  warm: () => Promise<unknown>;
  Draw: ComponentType<Props>;
};

/**
 * A page fetched as its own piece of code, with what stands in for it until
 * it is here. Code that didn't come throws where the page is drawn, and is
 * asked for again each time the page is opened, Try again included.
 */
export function view<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  Waiting: ComponentType = FrappLoading,
): View<Props> {
  type Code = Promise<ComponentType<Props>>;
  let ready: ComponentType<Props> | null = null;
  let loading: Code | null = null;
  const warm = (): Code => {
    loading ??= load().then(
      (Page) => (ready = Page),
      (error: unknown) => {
        loading = null;
        throw error;
      },
    );
    return loading;
  };

  function Fetched({ code, props }: { code: Code; props: Props }) {
    const Page = use(code);
    return <Page {...props} />;
  }

  return {
    warm,
    Draw: function Draw(props) {
      // Held here, over the Suspense: what waits under one starts again each
      // time it is drawn, and would ask without end for code that isn't there.
      const [{ Page, code }] = useState(() =>
        ready ? { Page: ready, code: null } : { Page: null, code: warm() },
      );
      // Fetched already, it draws at once: no loading shape for a frame.
      return Page ? (
        <Page {...props} />
      ) : (
        <Suspense fallback={<Waiting />}>
          <Fetched code={code} props={props} />
        </Suspense>
      );
    },
  };
}

/** What fails here is said where the page is drawn. */
export function warmQuietly(warm: () => Promise<unknown>): Promise<void> {
  return warm().then(
    () => {},
    () => {},
  );
}
