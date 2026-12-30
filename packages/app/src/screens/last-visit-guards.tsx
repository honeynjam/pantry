"use client";

import { brand } from "@pantry/backend/brand";
import { Component, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import type { LastVisit } from "../last-visit";
import { STALL_AFTER_MS } from "./loading";

/**
 * Around a page that may be showing the last visit (last-visit.ts). If it breaks on that data, the data
 * is dropped and the page loads as if this were the first visit, so a bad copy can never lock anyone out.
 * Errors from live data pass through.
 */
export class LastVisitBoundary extends Component<
  { fromLastVisit: boolean; onError: () => void; children: ReactNode },
  { error: unknown; failed: boolean }
> {
  override state = { error: undefined as unknown, failed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  override componentDidCatch() {
    if (this.props.fromLastVisit) this.props.onError();
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    if (!this.props.fromLastVisit) throw this.state.error;
    return null;
  }
}

/**
 * Around one screen, which may open from a copy of its own (`copy`). If it breaks, that copy goes and the screen
 * starts again without it, so it loads as usual. Breaking once more means it wasn't the copy: that error passes on.
 */
export class KeptCopyBoundary extends Component<
  { copy: string | null; visit: LastVisit; children: ReactNode },
  { error: unknown; failed: boolean; retried: boolean }
> {
  override state = { error: undefined as unknown, failed: false, retried: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }

  override componentDidCatch() {
    const { copy, visit } = this.props;
    if (copy === null || this.state.retried) return;
    visit.drop(copy);
    this.setState({ failed: false, retried: true });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.copy === null || this.state.retried) throw this.state.error;
    return null;
  }
}

/** On screen while the page shows the last visit: says so if the server still hasn't answered after a while. */
export function StillConnecting({ diagnostics }: { diagnostics: () => unknown }) {
  const diagnosticsRef = useRef(diagnostics);
  useEffect(() => {
    diagnosticsRef.current = diagnostics;
  });
  useEffect(() => {
    let id: string | number | undefined;
    const timer = setTimeout(() => {
      id = toast("Still connecting", {
        description:
          "This is how things were on your last visit. You can change issues again once it's connected.",
        duration: Infinity,
        action: { label: "Reload", onClick: () => window.location.reload() },
      });
      console.warn(
        `[${brand.name.toLowerCase()}] still connecting after ${STALL_AFTER_MS / 1000}s`,
        diagnosticsRef.current(),
      );
    }, STALL_AFTER_MS);
    return () => {
      clearTimeout(timer);
      if (id !== undefined) toast.dismiss(id);
    };
  }, []);
  return null;
}
