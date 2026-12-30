"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isChunkLoadError } from "@/lib/chunk-load-error";
import { loadVersionForCode } from "../new-version/new-version";
import { FrappError } from "../root/frapp-error";
import { FrappLoading } from "./system-pages";

/**
 * A page that throws, in the shell: Next's own boundary is under the page
 * Next drew, which this one stands in for. Like it, an error goes when the
 * member moves on, though Settings' addresses are all one window.
 *
 * `inPage`: around one page of Settings, inside its window, so the list and
 * Close stay when a page breaks.
 */
export class PageBoundary extends Component<
  {
    children: ReactNode;
    pathname: string;
    inPage?: boolean;
    /** What stands in while a newer version is looked for. */
    waiting?: ReactNode;
  },
  { error: Error | null; pathname: string }
> {
  override state = {
    error: null as Error | null,
    pathname: this.props.pathname,
  };

  static getDerivedStateFromProps(
    { pathname }: { pathname: string },
    state: { error: Error | null; pathname: string },
  ) {
    return pathname === state.pathname ? null : { error: null, pathname };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const { inPage, waiting = <FrappLoading /> } = this.props;
    const said = (
      <FrappError
        error={error}
        retry={() => this.setState({ error: null })}
        inShell
        inPage={inPage}
      />
    );
    return isChunkLoadError(error) ? (
      <CodeGone waiting={waiting}>{said}</CodeGone>
    ) : (
      said
    );
  }
}

/**
 * A page's code that didn't come. When a newer version is out, its files
 * went with the old one, so the app loads again at the address the member
 * asked for, as Next would have. Otherwise, or with something to lose, the
 * error itself (`children`) says so.
 */
function CodeGone({
  children,
  waiting,
}: {
  children: ReactNode;
  waiting: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [stays, setStays] = useState(false);
  useEffect(() => {
    let left = false;
    void loadVersionForCode(queryClient, () => left).then((loading) => {
      if (!left && !loading) setStays(true);
    });
    return () => {
      left = true;
    };
  }, [queryClient]);
  return stays ? children : waiting;
}
