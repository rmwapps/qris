---
name: ui-sdk
description: Builds interfaces with ui-sdk in React, Vue, Svelte, Solid, web components or Angular. Covers choosing and composing its components, building a component or behavior it doesn't ship from @ui-sdk/core (like a stepper, splitter, transfer list or emoji picker), making the interface usable by agents through createAgent, agent tools and WebMCP, and testing keyboard, focus, ARIA, server rendering and right to left, including writing tests for an existing component. Use whenever a project has @ui-sdk/* installed or the user mentions ui-sdk.
---

# Build with ui-sdk

ui-sdk is a library of UI behaviors: keyboard navigation, focus, selection, dismissal, popups, drag and drop and the ARIA they need. Its components are built from those behaviors and render no styles of their own, in React, Vue, Svelte, Solid, web components and Angular. `@ui-sdk/core/web.css` gives them an optional default look. When a component is missing, you build it from the same behaviors in `@ui-sdk/core`, and it gets the same keyboard, focus, server rendering and right to left support.

## Read first

Start with `node_modules/@ui-sdk/<framework>/docs/llms.txt` (`svelte` in this repo), then read only the pages the task needs. Prefer the installed docs over https://ui-sdk.dev/docs and never read `dist/*.js` as documentation. Full setup notes, no-build pages and Nuxt notes: [references/setup.md](references/setup.md).

## Pick your path

1. **Build an interface from our components**, like a settings page, a form or a command palette: read [references/build-interface.md](references/build-interface.md).
2. **Build a component or behavior ui-sdk doesn't ship**, or extend one of ours: read [references/create-component.md](references/create-component.md).

Most interfaces only need path 1. Every path ends with [references/agent-ready.md](references/agent-ready.md) and [references/testing.md](references/testing.md).

## Rules for every path

- **Import from entries**, e.g. `@ui-sdk/svelte/select`; never the package root or `@ui-sdk/core/internal/*`.
- **One shape everywhere.** Root and parts nested as the component page's Composition shows; change an element with `render`, never `as`.
- **Default or controlled.** `defaultValue` to start, or `value` + `onValueChange(value, details)` to control (Svelte: `bind:value`); `details` has `reason`, `source`, `cancel()`.
- **Name every control** with its label part (`FieldLabel`, `SelectLabel`, `DialogTitle`) or `aria-label` when there is no visible text.
- **Style from state.** Target `data-slot`, state attributes (`data-open`, `data-pressed`) and component CSS variables; never inline styles for state or generated ids. Read [references/styles.md](references/styles.md) when `web.css` is in use.
- **Import the ui-sdk layer.** `@import "@ui-sdk/core/layer.css";` goes first in the global stylesheet, above `@import "tailwindcss";` when present.
- **Check color in a real browser:** text 4.5:1 against its background; control edges, focus rings and state fills 3:1.
- **Key lists by value or id**, never by index. **RTL needs no provider**; components read `dir` from the page.
- **Comments are rare.** Only for a browser quirk, APG rule or trade-off, in one or two lines.
- **Don't hand-roll what we ship.** Check [references/build-interface.md](references/build-interface.md) before writing `role=`; a `div` with `role="listbox"`, `"menu"`, `"dialog"`, `"tablist"`, `"separator"`, `"switch"`, `"slider"`, `"radiogroup"`, `"toolbar"` or `"tree"` next to an installed ui-sdk package is almost always a bug.

## When you're done

1. **Typecheck** (`svelte-check` here; `tsc -b` or `-p <app config>` if the root config checks nothing).
2. **Write and run tests** ([references/testing.md](references/testing.md)); every interface gets the agent test from [references/agent-ready.md](references/agent-ready.md).
3. **Read your diff's comments** and **report** commands, exit codes, and anything the docs or types got wrong. Full checklist: [references/done.md](references/done.md).

## When ui-sdk has a bug

Work around it so the task finishes, then offer once to report it: "This looks like a bug in ui-sdk: <one sentence>. Want me to report it? I'll show you the issue before I file it." Never file without a yes; steps are in [references/report-a-bug.md](references/report-a-bug.md).
