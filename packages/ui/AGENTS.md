# packages/ui: design system and motion

Tokens, theme, components (Arc UI's look on Base UI), motion tokens and the Markdown editor.
The root AGENTS.md still applies; these rules are on top of it.

## Design rules

- The look is Arc UI's (uiarc.dev), decided by Kris on 22 Dec 2026. Use the components here before writing new UI;
  for something new, start from Arc's version and build its behaviour on Base UI (no Radix).
- src/arc holds Arc's own files. Keep them as they ship, so updates diff cleanly, and adapt them in src/components.
  Some are Arc Pro, not MIT: read src/arc/README.md before adding, copying or moving one.
- Quiet neutrals and one accent, blue by default. It marks the primary action, links and where you are; every other
  colour means something (status, priority, label, person, error). Both themes are first-class.
- The accent becomes a personal setting (Kris, 29 Dec 2026; spec §9c), so always use its tokens (`--accent`,
  `--link-accent` and what's built on them) and never assume it's blue. Status, priority and label colours never
  follow it.
- One h1 and one primary button per page. Weights 400 and 500 only. Sentence case, no uppercase labels, no em dashes.
- 13px UI text, 12px metadata; tabular figures for keys, counts and dates, mono only for code and tokens.
- Surface steps and hairlines separate things; shadows are for overlays. No cards inside cards.
- Colours, radii and spacing come from the tokens in src/styles/globals.css, never raw values.
- Check 390px and 1440px, light and dark.
- A visible focus ring for keyboard focus (:focus-visible) only.
- Every new token or component goes on the /design review page (src/design/), in light and dark.

## Motion rules

- Animate only with the motion tokens in src/lib/motion.ts (springs smooth / snappy / morph, the durations and
  eases) or their CSS mirrors in globals.css (`--duration-*`, `--ease-*`).
- Animate transform and opacity; one continuous movement per state change; springs for anything the user can
  reverse; exits faster than entrances; presses scale to pressScale, except elements that anchor a menu or popover.
  No scroll reveals or decorative loops. One exception: a drawn avatar (the chefs' mascots, the brand) blinks now and then
  (src/components/pantry-avatar.tsx); it stops under reduced motion.
- Every animation has a reduced-motion branch that keeps the end state and feedback and drops the travel:
  useMotionTransition / usePrefersReducedMotion in JS, a prefers-reduced-motion block in CSS.

## Working here

- The Markdown editor must round-trip agents' Markdown: untouched blocks are saved byte for byte. The fixtures in
  test/fixtures/markdown are exact on purpose; don't reformat them.
- Tests are vitest with happy-dom (`pnpm test`).
