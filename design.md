# Design: SnapTriage

How the workbench looks and why. `src/app/tokens.css` holds the UI tokens; this document
records what each role is for and the rules a change has to satisfy. Keep the two in step:
a token with no role here has no owner.

## System

- Genre: modern-minimal. A keyboard queue beside a reading pane, inside an adaptive shell.
- Warm, near-monochrome surfaces. Geist Sans for sentences, Geist Mono for machine data.
- Preserve semantic colour roles, routes, forms, and keyboard bindings during visual changes.

## Brand personality

| Dimension     | Position                              | Why                                                                              |
| ------------- | ------------------------------------- | -------------------------------------------------------------------------------- |
| Temperature   | Warm neutral, near-monochrome         | Sets the reading surface apart from the cool greys of other developer tools      |
| Density       | High                                  | The job is decisions per minute. Whitespace that costs a row costs a decision    |
| Tone of voice | Direct, second person, no exclamation | The user is a professional doing a repetitive task. The interface is a colleague |
| Energy        | Still                                 | Motion answers an action. Nothing moves on its own                               |
| Colour        | One accent, used only for data        | Priority and issue state are the only saturated things on screen                 |

In three words: precise, calm, compact.

## Colour

Reuse the shadcn role names in `tokens.css`. Values are OKLCH. Every text role must clear
4.5:1 on each surface it sits on, every control boundary 3:1, and focus 3:1 against its
neighbour. Check a change against those numbers, not against how it looks.

Surfaces, outermost first: `--background` is the canvas, `--card` the working surface (queue
and reading pane), `--muted` the recessed wells (keycaps, chips), `--sidebar` the
navigation. Dark mode keeps that order at lower lightness, so the working surface stays one
step above the canvas and `--muted` stays a well on top of it.

Text takes one of two roles: `--foreground` for anything a person reads, and
`--muted-foreground` for metadata, timestamps, and supporting sentences. There is no third
grey; if something must recede further than metadata, it does not belong on screen.

Semantic colour is reserved for state the data carries: `--state-open` for an open issue,
`--warning` for held writes and stale data, `--danger` for irreversible actions and rejected
writes, `--info` for neutral system messages. Chrome stays neutral.

Priority chips are tinted surfaces with matching text (`--priority-p0-*` through
`--priority-p3-*`). The hue order P0 red, P1 orange, P2 amber, P3 blue is monotonic in
urgency. P3 is blue, not green, because green already means open.

## Typography

Geist Sans for anything written by a person to a person: titles, bodies, labels, empty
states. Geist Mono for anything a machine emitted: issue numbers, repository slugs, counts,
timestamps, keycaps. `src/components/machine.tsx` enforces the split, so it does not depend
on each call site remembering.

The scale runs from 11px keycaps to a 28px page title. The queue's UI default is 13px on a
20px line, which with the 52/40/64 row heights is what lets fifteen rows (twenty at Dense)
fit on a 900px laptop. The reading pane uses 15px on a relaxed 1.6 line, because reading a
65KB issue body is a different task from scanning titles. Machine values carry tabular
figures, so a column of ages cannot go ragged.

## Shape and space

One base unit: 4px. Every row height, padding, gap, and inset is a multiple of it.

Radii: 6px for anything you press, 8px for anything that frames a panel, pill for status.

The system is flat. Shadows are the shadcn primitives' own, at `xs` on inputs and buttons and
`md`/`lg` on floating layers. Hierarchy comes from the surface ladder and hairlines, never
from boxes nested in boxes.

## Composition

| Property        | Value                                                                          |
| --------------- | ------------------------------------------------------------------------------ |
| Shell max width | 1600px, centred                                                                |
| Sidebar         | 232px, collapses to a 56px rail at 1024px, becomes a bar under 960px           |
| Queue row       | 28px fixed rail, title line, meta line indented to the title                   |
| Reading pane    | 72ch measure, reply composer pinned below                                      |
| Density         | Compact 52px rows (default), Dense 40px, Comfortable 64px                      |
| Toolbar         | One 48px row. A filter bar appears beneath it only while a narrowing is active |

The queue row is the product's primary surface, so its geometry is fixed. The priority rail
is always 28px, whether or not a row has a priority; that is what keeps every title on one
x. Everything else flows from the rail to the right padding, so a long title is a real
sentence rather than a fragment. The meta line sits under the title at the same indent and
carries repository, number, author, and age, with the age in a fixed trailing slot. A
repository that repeats the row above renders an em dash instead of the same truncated slug
twelve times.

Labels belong to the reading pane, not the row. The description and discussion share one
scrolling column with the composer pinned below it. Triage controls form one bar: priority,
Dismiss, Close, and a More menu for Wait, labels, assignees, snooze, and presets, which keeps
the first decision at three visible choices.

An empty queue owns the content width unless the reader opens a pinned follow-up. The
toolbar keeps search and filters available while a narrowing is active, even at zero
matches. An empty, unnarrowed queue shows identity and sync.

Small screens: navigation becomes a horizontal bar and the inbox opens on the queue.
Selecting a row, pressing Enter, or opening a follow-up gives the issue the full width and
hides the queue toolbar, so the reading column owns the screen. Closing it returns to the
queue.

Repositories and settings use one capped content measure with section labels beside their
controls. Public pages share the same system with a product-led opening and larger type.

## Controls and motion

App controls are 32px, 44px on a coarse pointer and for the phone composer's Send. Public
primary actions are 44px.

Focus is one language everywhere: a 2px ink outline at a 2px offset, and `-3px` inside a
scroll container so it is not clipped. The command palette's search field is the one
exception: it sits inside a dialog that already frames it, so the outline moves to the input's
wrapper rather than drawing a second border.

Motion answers an action. 120ms for a state change, 180ms for a panel, 0ms for selection and
focus, which must feel synchronous. Reduced motion snaps instead of animating; reduced
transparency turns translucent chrome solid.

Use the shared wrappers. Never edit the `src/components/ui/*` primitives to change a look;
wrap them.

## State

A row carries two signals, and they differ by mechanism rather than hue, so they survive
greyscale and colour blindness:

| Signal             | Mechanism                                             |
| ------------------ | ----------------------------------------------------- |
| Selection (cursor) | Fill `--selection-surface` plus a 2px left rule       |
| Held write         | A second 2px `--warning` rule at a 4px inset, no fill |

A rejected write leaves no mark on the row. The provider's rejection appears in the reading
pane and the row reverts to its previous state, so there is nothing left to paint.

## Accessibility

Body and metadata text clear 4.5:1 in both themes, controls 3:1, focus 3:1 at 2px. The
smallest target is the 14px bulk checkbox, which the queue keeps off the tab order and pairs
with a `Select all` control in the footer; everything else is at least 32px, and 44px on a
coarse pointer. Every action is reachable from the keyboard, no surface traps focus, and
colour is never the only signal. One `main` and one `h1` per page, dialogs labelled, live
regions polite and reserved for selection and write results.

## Voice

Verbs for actions, nouns for state, sentence case for controls, no exclamation marks. Say
what happened, why, and the one next action. An error never blames the user and never reads
as an empty state.

| Instead of              | Write                           |
| ----------------------- | ------------------------------- |
| Batch push              | Write changes                   |
| Apply preset            | Use saved decision              |
| Provider account        | GitHub account                  |
| Saved view              | Saved filter                    |
| No repositories to show | Could not reach GitHub. Retry   |
| Failed to fetch issues  | Could not load the queue. Retry |

## Do not

Gradients, glassmorphism, bento grids, KPI cards, invented metrics, decorative status dots,
photographs on workbench surfaces, nested cards, shadows on every control, entrance
animations on list rows, emoji in UI chrome, purple or indigo as a brand accent.

## Files

`src/app/tokens.css` holds the values. `src/app/base.css` holds the document reset, focus,
and forced-colours handling. `src/app/globals.css` holds the shell, the row grid, density,
and the overrides that keep the shadcn primitives on this system.

## Brand Logo & Iconography

Two lines join to represent one issue queue across GitHub and GitLab. The
[reference mark](public/assets/logo-mark.svg) uses an 8-unit stroke, round caps, and
symmetric 45-degree branches on a 64-unit grid. If the geometry changes, update this
section and the logo variants together.

- **Usage.** Use `Wordmark` in navigation and anywhere inside the app, because it inherits
  the active theme. Outside the app, pick the file that contrasts with the page you are
  putting it on: `public/assets/logo-mark.svg` and `logo-full.svg` carry `#0F0F0F` for light
  pages, and `logo-mark-inverse.svg` and `logo-full-inverse.svg` carry `#F2F0EE` for dark
  ones. `public/assets/favicon.svg` is wired as the browser tab icon in `src/app/layout.tsx`.
  The wordmark glyphs are Geist Semibold traced to paths, so no font has to be loaded.
- **Size and clear space.** The square mark has a minimum size of 16px. The horizontal
  lockup has a minimum height of 20px. Leave one stroke width between the visible
  artwork and adjacent content. Any space built into the SVG counts toward this margin.
- **Colour.** The app mark inherits the active theme's foreground, so it is never drawn
  against a surface it was not intended for. The standalone SVGs have a fixed ink because
  they cannot read the host page's theme; the file name says which page each is for.
  Saturated colours indicate issue state and priority.
