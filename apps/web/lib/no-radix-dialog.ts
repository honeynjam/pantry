// Takes the place of @radix-ui/react-dialog (next.config.ts). The palette's package, cmdk, imports it for a dialog of
// its own, and there's no way to leave that out. Pantry has its dialogs from packages/ui, so it was 16 kB on every page
// for nothing. Drawing one of these says so.
function unused(): never {
  throw new Error("Radix's dialog isn't in Pantry. Use packages/ui/src/components/dialog.tsx.");
}

export { unused as Content, unused as Overlay, unused as Portal, unused as Root };
