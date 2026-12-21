<script lang="ts">
  import { onDestroy } from "svelte";
  import { Button } from "@ui-sdk/svelte/button";
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
  } from "@ui-sdk/svelte/dialog";
  import { Field, FieldDescription, FieldLabel } from "@ui-sdk/svelte/field";
  import { Input, InputClear, InputGroup } from "@ui-sdk/svelte/input";
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectItemIndicator,
    SelectTrigger,
    SelectValue,
  } from "@ui-sdk/svelte/select";
  import { Switch, SwitchThumb } from "@ui-sdk/svelte/switch";
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs";
  import {
    Toast,
    ToastClose,
    ToastDescription,
    ToastRegion,
    ToastTitle,
    createToaster,
  } from "@ui-sdk/svelte/toast";

  type Environment = "production" | "staging" | "sandbox";

  const environments: {
    value: Environment;
    label: string;
    hint: string;
  }[] = [
    {
      value: "production",
      label: "Production",
      hint: "Serves live traffic",
    },
    { value: "staging", label: "Staging", hint: "Pre-release checks" },
    { value: "sandbox", label: "Sandbox", hint: "Local testing" },
  ];

  const features = [
    {
      tag: "Svelte 5",
      title: "Runes all the way down",
      body: "$state holds the workspace, $derived computes the preview, and props stay typed in TypeScript.",
      code: "const ready = $derived(trimmed.length > 0 && validUrl)",
    },
    {
      tag: "Tailwind CSS v4",
      title: "Theme tokens in CSS",
      body: "Colors live in @theme and follow the system color scheme through light-dark().",
      code: '@import "tailwindcss";',
    },
    {
      tag: "UI SDK",
      title: "Behaviors you don't rebuild",
      body: "Tabs, Select, Dialog, Switch, Field, Button and Toast handle keyboard, focus, dismissal and ARIA.",
      code: 'import { Dialog } from "@ui-sdk/svelte/dialog"',
    },
  ];

  let linkName = $state("Checkout Jakarta");
  let endpoint = $state("https://pay.example.com/qris");
  let environment = $state<Environment>("production");
  let requireAuth = $state(true);
  let autoRedirect = $state(false);
  let draftName = $state("");
  let savedAt = $state<string | null>(null);

  const trimmedName = $derived(linkName.trim());
  const activeEnvironment = $derived(
    environments.find((item) => item.value === environment) ?? environments[0],
  );
  const slug = $derived(
    trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "untitled",
  );
  const looksLikeUrl = $derived(/^https:\/\/\S+$/.test(endpoint.trim()));
  const ready = $derived(trimmedName.length > 0 && looksLikeUrl);

  const toaster = createToaster();
  onDestroy(() => toaster.dismiss());

  async function saveLink() {
    await new Promise((resolve) => setTimeout(resolve, 600));
    savedAt = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    toaster.success("Link saved", {
      description: `${trimmedName} is ready for ${activeEnvironment.label.toLowerCase()}.`,
    });
  }

  function resetLink() {
    linkName = "Checkout Jakarta";
    endpoint = "https://pay.example.com/qris";
    environment = "production";
    requireAuth = true;
    autoRedirect = false;
    savedAt = null;
  }

  function handleDialogOpenChange(
    open: boolean,
    details: { returnValue?: string },
  ) {
    if (open) {
      draftName = "";
      return;
    }

    if (details.returnValue === "create" && draftName.trim()) {
      linkName = draftName.trim();
      savedAt = null;
      toaster.success("Link created", {
        description: `“${linkName}” is loaded in the workspace.`,
      });
    }
  }
</script>

<div class="relative min-h-dvh overflow-x-clip bg-canvas text-ink">
  <div
    class="hero-glow pointer-events-none absolute inset-x-0 top-0 h-[540px] opacity-90"
    aria-hidden="true"
  ></div>

  <header
    class="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md"
  >
    <div
      class="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8"
    >
      <a href="/" class="flex items-center gap-2.5 no-underline">
        <span
          class="grid size-8 place-items-center rounded-xl bg-brand text-brand-ink shadow-sm"
        >
          <svg
            class="size-4.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
          </svg>
        </span>
        <span class="text-sm font-semibold tracking-tight text-ink">
          QRIS URL
        </span>
        <span
          class="rounded-full border border-line bg-panel px-2 py-0.5 text-[11px] font-medium text-ink-muted"
        >
          starter
        </span>
      </a>

      <nav class="flex items-center gap-1 text-sm">
        <a
          class="hidden rounded-lg px-3 py-2 font-medium text-ink-muted no-underline transition-colors hover:bg-panel-strong hover:text-ink sm:inline-flex"
          href="#stack"
        >
          Stack
        </a>
        <a
          class="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-medium text-ink-muted no-underline transition-colors hover:bg-panel-strong hover:text-ink"
          href="https://github.com/vercel-labs/ui"
          target="_blank"
          rel="noreferrer"
        >
          vercel-labs/ui
          <svg
            class="size-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M7 17 17 7" />
            <path d="M7 7h10v10" />
          </svg>
        </a>
      </nav>
    </div>
  </header>

  <main class="relative z-10 mx-auto max-w-6xl px-5 pb-8 sm:px-8">
    <section
      class="grid items-center gap-12 py-12 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-20"
    >
      <div class="flex flex-col items-start gap-6">
        <span
          class="inline-flex items-center gap-2 rounded-full border border-line bg-panel/80 px-3 py-1 text-xs font-medium text-ink-muted backdrop-blur"
        >
          <span class="size-1.5 rounded-full bg-brand" aria-hidden="true"></span>
          Vite 8 · Svelte 5 · Tailwind v4 · UI SDK
        </span>

        <div class="flex flex-col gap-4">
          <h1
            class="text-balance text-4xl font-semibold tracking-tight text-ink sm:text-5xl sm:leading-[1.08]"
          >
            A behavior-first starter for your next
            <span class="text-brand">interface.</span>
          </h1>
          <p class="max-w-xl text-pretty text-base leading-7 text-ink-muted">
            Vite, Svelte 5 runes, Tailwind CSS v4 and the UI SDK Svelte adapter
            wired together. The link workspace is live: edit a field, flip a
            switch, or save to fire a toast.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <Dialog onOpenChange={handleDialogOpenChange}>
            <DialogTrigger data-variant="solid">New link</DialogTrigger>
            <DialogBackdrop />
            <DialogContent>
              <div class="flex flex-col gap-1.5">
                <DialogTitle class="text-lg font-semibold tracking-tight">
                  Create a link
                </DialogTitle>
                <DialogDescription class="text-sm leading-6 text-ink-muted">
                  Give the link a name. Access rules and routing stay editable
                  in the workspace.
                </DialogDescription>
              </div>
              <Field name="draft-name">
                <FieldLabel>Link name</FieldLabel>
                <Input
                  bind:value={draftName}
                  placeholder="Checkout Bandung"
                  maxlength={48}
                  autocomplete="off"
                />
                <FieldDescription>You can rename it later.</FieldDescription>
              </Field>
              <div
                class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
              >
                <DialogClose>Cancel</DialogClose>
                <DialogClose
                  data-variant="solid"
                  value="create"
                  disabled={!draftName.trim()}
                >
                  Create link
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>

          <Button>
            {#snippet render({ props })}
              <a
                {...props}
                href="https://ui-sdk.dev/docs/svelte"
                target="_blank"
                rel="noreferrer"
              >
                UI SDK docs
              </a>
            {/snippet}
          </Button>
        </div>

        <div class="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-muted">
          <span class="inline-flex items-center gap-1.5">
            <span class="size-1.5 rounded-full bg-success" aria-hidden="true"
            ></span>
            npm run dev
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="size-1.5 rounded-full bg-brand" aria-hidden="true"
            ></span>
            npm run check
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="size-1.5 rounded-full bg-ink-muted" aria-hidden="true"
            ></span>
            npm run build
          </span>
        </div>
      </div>

      <div id="workspace" class="scroll-mt-24">
        <div
          class="overflow-hidden rounded-3xl border border-line bg-panel shadow-xl shadow-black/5"
        >
          <div
            class="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6"
          >
            <div class="flex min-w-0 items-center gap-3">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"
              >
                <svg
                  class="size-4.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
                  <path
                    d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"
                  />
                </svg>
              </span>
              <div class="min-w-0">
                <p class="text-sm font-semibold tracking-tight text-ink">
                  Link workspace
                </p>
                <p class="truncate text-xs text-ink-muted">
                  Svelte runes + UI SDK components
                </p>
              </div>
            </div>
            <span
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink-muted"
            >
              <span class="size-1.5 rounded-full bg-success" aria-hidden="true"
              ></span>
              {activeEnvironment.label}
            </span>
          </div>

          <div class="p-5 sm:p-6">
            <Tabs defaultValue="details">
              <TabsList aria-label="Link workspace">
                <TabsTab value="details">Details</TabsTab>
                <TabsTab value="access">Access</TabsTab>
                <TabsTab value="preview">Preview</TabsTab>
              </TabsList>

              <TabsPanel value="details" class="flex flex-col gap-5 pt-5">
                <Field name="link-name">
                  <div class="flex items-center justify-between gap-2">
                    <FieldLabel>Link name</FieldLabel>
                    <span class="text-[11px] tabular-nums text-ink-muted">
                      {linkName.length} / 48
                    </span>
                  </div>
                  <InputGroup>
                    <Input
                      bind:value={linkName}
                      placeholder="Checkout Jakarta"
                      maxlength={48}
                      autocomplete="off"
                    />
                    <InputClear aria-label="Clear link name">
                      <svg
                        class="size-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        aria-hidden="true"
                      >
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </InputClear>
                  </InputGroup>
                  <FieldDescription>
                    URL slug:
                    <code class="font-mono text-xs">/{slug}</code>
                  </FieldDescription>
                </Field>

                <Field name="environment">
                  <FieldLabel>Environment</FieldLabel>
                  <Select items={environments} bind:value={environment}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {#each environments as option (option.value)}
                        <SelectItem value={option.value}>
                          <span class="flex flex-col">
                            <span>{option.label}</span>
                            <span class="text-xs text-ink-muted"
                              >{option.hint}</span
                            >
                          </span>
                          <SelectItemIndicator />
                        </SelectItem>
                      {/each}
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Controls which routing table receives the link.
                  </FieldDescription>
                </Field>

                <Field name="endpoint">
                  <FieldLabel>Endpoint URL</FieldLabel>
                  <Input
                    type="url"
                    bind:value={endpoint}
                    placeholder="https://pay.example.com/qris"
                    autocomplete="off"
                    spellcheck="false"
                  />
                  <FieldDescription>
                    {#if looksLikeUrl}
                      Requests will be forwarded to this HTTPS endpoint.
                    {:else}
                      Enter a full URL starting with https://.
                    {/if}
                  </FieldDescription>
                </Field>
              </TabsPanel>

              <TabsPanel value="access" class="flex flex-col gap-5 pt-5">
                <Field
                  class="flex-row items-center justify-between gap-4 rounded-2xl border border-line bg-canvas p-4"
                >
                  <div class="flex flex-col gap-1">
                    <FieldLabel>Require ENC authorization</FieldLabel>
                    <FieldDescription>
                      Reject API calls without a valid signed Authorization
                      header.
                    </FieldDescription>
                  </div>
                  <Switch bind:checked={requireAuth}>
                    <SwitchThumb />
                  </Switch>
                </Field>

                <Field
                  class="flex-row items-center justify-between gap-4 rounded-2xl border border-line bg-canvas p-4"
                >
                  <div class="flex flex-col gap-1">
                    <FieldLabel>Auto-redirect after check-in</FieldLabel>
                    <FieldDescription>
                      Send the customer onward as soon as the check-in succeeds.
                    </FieldDescription>
                  </div>
                  <Switch bind:checked={autoRedirect}>
                    <SwitchThumb />
                  </Switch>
                </Field>

                <div class="rounded-2xl border border-line bg-canvas p-4">
                  <p class="text-sm font-medium text-ink">Request policy</p>
                  <p class="mt-1 text-sm leading-6 text-ink-muted">
                    {#if requireAuth}
                      Each request must carry
                      <code class="font-mono text-xs"
                        >Authorization: ENC Key=…, Signature=…</code
                      >
                      before it is routed.
                    {:else}
                      Requests are routed without checking the
                      <code class="font-mono text-xs">ENC</code> authorization
                      header.
                    {/if}
                    {#if autoRedirect}
                      Successful check-ins answer with a redirect.
                    {:else}
                      Successful check-ins return a JSON response.
                    {/if}
                  </p>
                </div>
              </TabsPanel>

              <TabsPanel value="preview" class="flex flex-col gap-4 pt-5">
                <div class="rounded-2xl border border-line bg-canvas p-4">
                  <div class="flex items-center justify-between gap-3">
                    <p
                      class="text-[11px] font-semibold tracking-[0.14em] text-ink-muted uppercase"
                    >
                      Preview
                    </p>
                    <span
                      class="rounded-full border px-2 py-0.5 text-[11px] font-medium {ready
                        ? 'border-success/40 bg-panel text-ink'
                        : 'border-line bg-panel text-ink-muted'}"
                    >
                      {ready ? "Ready" : "Needs details"}
                    </span>
                  </div>
                  <p class="mt-3 truncate text-lg font-semibold tracking-tight">
                    {trimmedName || "Untitled link"}
                  </p>
                  <p class="mt-1 truncate font-mono text-xs text-ink-muted">
                    /{slug} · {activeEnvironment.label.toLowerCase()}
                  </p>

                  <dl class="mt-4 grid gap-2.5 border-t border-line pt-4 text-sm">
                    <div class="flex items-start justify-between gap-4">
                      <dt class="text-ink-muted">Endpoint</dt>
                      <dd
                        class="max-w-[65%] truncate text-right font-mono text-xs text-ink"
                        title={endpoint}
                      >
                        {endpoint}
                      </dd>
                    </div>
                    <div class="flex items-start justify-between gap-4">
                      <dt class="text-ink-muted">ENC authorization</dt>
                      <dd class="font-medium text-ink">
                        {requireAuth ? "Required" : "Off"}
                      </dd>
                    </div>
                    <div class="flex items-start justify-between gap-4">
                      <dt class="text-ink-muted">After check-in</dt>
                      <dd class="font-medium text-ink">
                        {autoRedirect ? "Redirect" : "JSON response"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <Button
                    data-variant="solid"
                    disabled={!ready}
                    focusableWhenDisabled
                    aria-describedby="save-hint"
                    pendingAnnouncement="Saving link"
                    onclick={saveLink}
                  >
                    Save link
                  </Button>
                  <Button onclick={resetLink}>Reset</Button>
                  <p id="save-hint" class="text-xs text-ink-muted">
                    {#if !ready}
                      Add a name and an https:// endpoint to save.
                    {:else if savedAt}
                      Saved at {savedAt}.
                    {:else}
                      Ready to save.
                    {/if}
                  </p>
                </div>
              </TabsPanel>
            </Tabs>
          </div>
        </div>
      </div>
    </section>

    <section
      id="stack"
      class="grid scroll-mt-24 gap-4 border-t border-line py-12 md:grid-cols-3"
    >
      {#each features as feature (feature.tag)}
        <article
          class="flex flex-col gap-3 rounded-2xl border border-line bg-panel p-5"
        >
          <span
            class="w-fit rounded-full bg-brand-soft px-2.5 py-1 text-xs font-medium text-brand"
          >
            {feature.tag}
          </span>
          <h2 class="text-base font-semibold tracking-tight text-ink">
            {feature.title}
          </h2>
          <p class="text-sm leading-6 text-ink-muted">{feature.body}</p>
          <code
            class="mt-auto overflow-x-auto rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink"
          >
            {feature.code}
          </code>
        </article>
      {/each}
    </section>
  </main>

  <footer class="relative z-10 border-t border-line">
    <div
      class="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-8"
    >
      <p>Vite · Svelte 5 runes · Tailwind CSS v4 · UI SDK</p>
      <p>
        Edit <code class="font-mono text-xs">src/App.svelte</code> to change this
        page.
      </p>
    </div>
  </footer>

  <ToastRegion toaster={toaster}>
    <Toast>
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <ToastTitle />
        <ToastDescription />
      </div>
      <ToastClose aria-label="Dismiss notification" />
    </Toast>
  </ToastRegion>
</div>
