"use client";

import type { MarkdownEditor as Editor } from "@pantry/ui/components/markdown-editor";
import { createElement, useState, type ComponentProps, type ReactNode } from "react";
import { onDemand } from "../lib/on-demand";

export type { MarkdownEditorHandle } from "@pantry/ui/components/markdown-editor";

/*
 * The markdown editor (Tiptap, ProseMirror, marked: ~450 kB of the bundle) is loaded on first use,
 * so screens without one (sign-in, lists, boards) don't ship it. The app shell preloads it when the
 * browser is idle, and the issue and space-settings screens as soon as they mount, so it's normally
 * there before it's needed. Screens ask `useMarkdownEditorReady()` and wait for it the way they wait
 * for their query.
 */
const editor = onDemand("the markdown editor", () =>
  import("@pantry/ui/components/markdown-editor").then((module) => module.MarkdownEditor),
);

export const preloadMarkdownEditor = editor.preload;

/** Whether the editor has loaded; starts loading it if it hasn't. */
export function useMarkdownEditorReady(): boolean {
  return editor.useLoaded() !== null;
}

/**
 * For a page that can do without: whether to hold it back a moment more, so that markdown doesn't come in later and
 * push the rest down. Not when the editor can't be loaded.
 */
export function useAwaitMarkdownEditor(): boolean {
  const ready = useMarkdownEditorReady();
  const failed = editor.useFailed();
  // Once is enough: what the page then shows asks for the editor again, and that's a new try.
  const [over, setOver] = useState(false);
  if (!over && (ready || failed)) setOver(true);
  return !over;
}

/** The markdown editor once it has loaded, `fallback` until then (nothing by default). */
export function MarkdownEditor({
  fallback = null,
  ...props
}: ComponentProps<typeof Editor> & { fallback?: ReactNode }) {
  const Loaded = editor.useLoaded();
  return Loaded ? createElement(Loaded, props) : fallback;
}
