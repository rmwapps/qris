# QRIS URL — Starter

Vite + Svelte 5 (runes) + Tailwind CSS v4 + [UI SDK](https://github.com/vercel-labs/ui).

## Scripts

```bash
npm install
npm run dev
npm run check
npm run build
npm run preview
```

## What is wired up

- `vite.config.ts` registers `@tailwindcss/vite` and `@sveltejs/vite-plugin-svelte`.
- `src/app.css` imports `@ui-sdk/core/layer.css`, Tailwind CSS, and `@ui-sdk/core/web.css` in `layer(components)`. Theme tokens are declared with `@theme` and `light-dark()` so the UI follows the system color scheme.
- `src/App.svelte` uses Svelte 5 runes (`$state`, `$derived`) alongside UI SDK Svelte parts: `Tabs`, `Select`, `Field`/`Input`, `Switch`, `Button`, `Dialog`, and `Toast`.
- `AGENTS.md` points coding agents at the UI SDK docs shipped in `node_modules/@ui-sdk/svelte/docs`.

## UI SDK references

- Svelte docs: https://ui-sdk.dev/docs/svelte
- Installed docs index: `node_modules/@ui-sdk/svelte/docs/llms.txt`
- Source: https://github.com/vercel-labs/ui
