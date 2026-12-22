# Arc UI

The look of the app comes from [Arc UI](https://uiarc.dev) by Elia Kuratli. This folder holds the files taken from
it, changed only where they had to be: wrapped in Tailwind's `components` layer so utilities win, and with dark mode
under `.dark`.

| File                      | From                | Licence                      |
| ------------------------- | ------------------- | ---------------------------- |
| `foundation.css`          | Arc's design tokens | MIT, (c) 2026 Elia Kuratli   |
| `motion-tokens.ts`        | Arc's motion tokens | MIT, (c) 2026 Elia Kuratli   |
| `button.module.css`       | Button              | MIT, (c) 2026 Elia Kuratli   |
| `badge.module.css`        | Badge               | MIT, (c) 2026 Elia Kuratli   |
| `screen-shell.module.css` | Screen shell        | **Arc Pro license, not MIT** |

`../components/sidebar.tsx` is adapted from the same screen shell.

## Arc Pro files

Files marked Arc Pro are used under the [Arc Pro license](https://uiarc.dev/license), which allows them in an
open-source end product as one part of it. They are **not covered by this repository's MIT license**:

- You can run, change and self-host Pantry with them in it.
- Don't take them out to use in another project, or share them as a component library, UI kit or template. For that,
  get [Arc Pro](https://uiarc.dev/pricing).
- Keep the notice at the top of each file.

## Updating

Copy a newer version from uiarc.dev and make the same two changes. Never commit an Arc Pro token, and don't add an
Arc package registry to the repo: clones and CI must build with nothing but what's here.
