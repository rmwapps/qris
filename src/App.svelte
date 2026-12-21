<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { Button } from "@ui-sdk/svelte/button";

  interface QrisResult {
    nama: string;
    merchant: string;
    status: string;
    nmid: string;
    url: string;
  }

  interface QrisView {
    reseller_code: string;
    date: string;
    theme: { color: string };
    result: QrisResult;
  }

  interface LoadFailure {
    title: string;
    message: string;
    retry: boolean;
    debug: string[];
  }

  const AUTH_PLACEHOLDER = "__DAILY_CHECKIN_AUTH__";

  let phase = $state<"loading" | "ready" | "error">("loading");
  let data = $state<QrisView | null>(null);
  let failure = $state<LoadFailure | null>(null);
  let controller: AbortController | null = null;

  const accent = $derived(data?.theme.color ?? null);
  const pageStyle = $derived(accent ? `--accent: ${accent};` : undefined);
  const qrUrl = $derived(data?.result.url ?? "");
  const imageAlt = $derived(
    data
      ? `QRIS ${data.result.merchant} untuk ${data.result.nama}`
      : "QRIS code",
  );

  function inspectAuthMeta(): { authorization: string; debug: string } {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="daily-checkin-auth"]',
    );
    if (!meta) {
      return { authorization: "", debug: "meta tag: missing" };
    }
    const raw = meta.content.trim();
    if (!raw) {
      return { authorization: "", debug: "meta tag: empty" };
    }
    if (raw === AUTH_PLACEHOLDER) {
      return {
        authorization: "",
        debug: "meta tag: placeholder (handshake did not run)",
      };
    }
    const scheme = raw.startsWith("ENC ") ? "ENC scheme" : "unexpected scheme";
    return {
      authorization: raw,
      debug: `meta tag: present (${scheme}, ${raw.length} chars)`,
    };
  }

  function fail(
    title: string,
    message: string,
    retry: boolean,
    debug: string[],
  ): LoadFailure {
    return { title, message, retry, debug };
  }

  function isQrisView(value: unknown): value is QrisView {
    if (typeof value !== "object" || value === null) return false;
    const record = value as Record<string, unknown>;
    const theme = record.theme;
    const result = record.result;
    if (typeof record.reseller_code !== "string") return false;
    if (typeof record.date !== "string") return false;
    if (typeof theme !== "object" || theme === null) return false;
    if (typeof result !== "object" || result === null) return false;
    const color = (theme as Record<string, unknown>).color;
    if (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) {
      return false;
    }
    const qr = result as Record<string, unknown>;
    return (
      typeof qr.nama === "string" &&
      typeof qr.merchant === "string" &&
      typeof qr.status === "string" &&
      typeof qr.nmid === "string" &&
      typeof qr.url === "string" &&
      qr.url.startsWith("https://")
    );
  }

  async function load(): Promise<void> {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    phase = "loading";
    failure = null;
    data = null;

    const inspected = inspectAuthMeta();
    const authorization = inspected.authorization;
    const baseDebug = [
      inspected.debug,
      `page path: ${window.location.pathname}`,
    ];
    if (!authorization) {
      failure = fail(
        "Authorization not available",
        "This page was served without an injected ENC authorization. Open / from the parent app with an Authorization: ENC ... header; on Vercel, middleware.ts rewrites / to api/entry.ts, which injects the header into the meta tag.",
        false,
        baseDebug,
      );
      phase = "error";
      controller = null;
      return;
    }

    try {
      const response = await fetch("/api/qris", {
        headers: {
          Authorization: authorization,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: current.signal,
      });
      if (current.signal.aborted) return;

      if (!response.ok) {
        let reason = "unknown";
        try {
          const errorBody: unknown = await response.json();
          if (typeof errorBody === "object" && errorBody !== null) {
            const candidate = (errorBody as Record<string, unknown>).reason;
            if (
              typeof candidate === "string" &&
              /^[a-z0-9_]+$/.test(candidate)
            ) {
              reason = candidate;
            }
          }
        } catch {
          // The response body is optional diagnostics.
        }
        const debug = [
          ...baseDebug,
          `api status: ${response.status}`,
          `api reason: ${reason}`,
        ];
        if (response.status === 401) {
          failure = fail(
            "Authorization not accepted",
            "The ENC header could not be verified or has expired. Re-run the handshake and try again.",
            true,
            debug,
          );
        } else if (response.status === 500) {
          failure = fail(
            "Service not configured",
            "The QRIS function is missing or has invalid server secrets. Check the Vercel environment variables.",
            false,
            debug,
          );
        } else {
          failure = fail(
            "QRIS lookup unavailable",
            "The upstream QRIS service did not return a usable result. Try again in a moment.",
            true,
            debug,
          );
        }
        phase = "error";
        return;
      }

      const payload: unknown = await response.json();
      if (current.signal.aborted) return;
      if (!isQrisView(payload)) {
        failure = fail(
          "Unexpected response",
          "The QRIS function returned data this page cannot display.",
          true,
          [...baseDebug, "api status: 200", "response shape: invalid"],
        );
        phase = "error";
        return;
      }

      data = payload;
      phase = "ready";
    } catch {
      if (current.signal.aborted) return;
      failure = fail(
        "Could not load QRIS",
        "Check the connection and try again.",
        true,
        [...baseDebug, "api status: network error"],
      );
      phase = "error";
    } finally {
      if (controller === current) controller = null;
    }
  }

  onMount(() => {
    void load();
  });
  onDestroy(() => controller?.abort());
</script>

<div
  class="qr-themed relative min-h-dvh overflow-x-clip bg-canvas text-ink"
  style={pageStyle}
>
  <div
    class="qr-aurora pointer-events-none absolute inset-x-0 top-0 h-[420px]"
    aria-hidden="true"
  ></div>

  <div class="relative z-10 flex min-h-dvh flex-col">
    <header
      class="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-5 pt-5 sm:px-6"
    >
      <div class="flex items-center gap-2.5">
        <span
          class="grid size-8 place-items-center rounded-xl bg-accent-soft text-ink ring-1 ring-accent-line"
          aria-hidden="true"
        >
          <svg
            class="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect width="5" height="5" x="3" y="3" rx="1"></rect>
            <rect width="5" height="5" x="16" y="3" rx="1"></rect>
            <rect width="5" height="5" x="3" y="16" rx="1"></rect>
            <path d="M21 16h-3a2 2 0 0 0-2 2v3"></path>
            <path d="M21 21v.01"></path>
            <path d="M12 7v3a2 2 0 0 1-2 2H7"></path>
            <path d="M3 12h.01"></path>
            <path d="M12 3h.01"></path>
            <path d="M12 16v.01"></path>
            <path d="M16 12h1"></path>
            <path d="M21 12v.01"></path>
            <path d="M12 21v-1"></path>
          </svg>
        </span>
        <span class="text-sm font-semibold tracking-tight text-ink">
          QRIS Lookup
        </span>
      </div>

      {#if phase === "ready"}
        <span
          class="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel/80 px-2.5 py-1 text-[11px] font-medium text-ink-muted backdrop-blur"
        >
          <span class="size-1.5 rounded-full bg-success" aria-hidden="true"
          ></span>
          Verified ENC
        </span>
      {/if}
    </header>

    <main
      class="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-8 sm:px-6 sm:py-10"
    >
      {#if phase === "loading"}
        <section
          class="rounded-[30px] border border-line bg-panel p-6 shadow-xl shadow-black/5 sm:p-7"
          aria-busy="true"
          aria-live="polite"
        >
          <div class="flex items-center gap-3 text-sm font-medium text-ink-muted">
            <span
              class="size-4 animate-spin rounded-full border-2 border-line border-t-ink"
              aria-hidden="true"
            ></span>
            Loading QRIS…
          </div>
          <div
            class="mx-auto mt-6 aspect-square w-full max-w-[286px] animate-pulse rounded-3xl bg-panel-strong"
          ></div>
          <div class="mt-5 space-y-2.5">
            <div class="h-4 w-2/3 animate-pulse rounded-full bg-panel-strong"></div>
            <div class="h-4 w-1/2 animate-pulse rounded-full bg-panel-strong"></div>
          </div>
        </section>
      {:else if phase === "error" && failure}
        <section
          class="rounded-[30px] border border-line bg-panel p-6 shadow-xl shadow-black/5 sm:p-8"
          role="alert"
        >
          <span
            class="grid size-11 place-items-center rounded-2xl bg-panel-strong text-danger"
            aria-hidden="true"
          >
            <svg
              class="size-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M12 8v4"></path>
              <path d="M12 16h.01"></path>
            </svg>
          </span>
          <h1 class="mt-4 text-xl font-semibold tracking-tight text-ink">
            {failure.title}
          </h1>
          <p class="mt-2 text-sm leading-6 text-ink-muted">
            {failure.message}
          </p>
          <details
            open
            class="mt-4 rounded-2xl border border-line bg-panel-strong/60 p-3.5 text-xs"
          >
            <summary
              class="cursor-pointer select-none font-semibold text-ink"
            >
              Debug details
            </summary>
            <pre
              class="mt-3 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-ink-muted"
            >{failure.debug.join("\n")}</pre>
          </details>
          {#if failure.retry}
            <div class="mt-6">
              <Button
                onclick={load}
                pendingAnnouncement="Loading QRIS"
                class="h-auto rounded-2xl px-5 py-3 text-sm font-semibold"
              >
                Try again
              </Button>
            </div>
          {/if}
        </section>
      {:else if data}
        <article
          class="overflow-hidden rounded-[30px] border border-accent-line bg-panel shadow-2xl shadow-black/10"
        >
          <div class="h-1.5 w-full bg-accent"></div>
          <div class="flex flex-col gap-5 p-5 sm:p-7">
            <header class="flex items-start justify-between gap-4">
              <div class="min-w-0">
                <p
                  class="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted"
                >
                  Merchant QRIS
                </p>
                <h1
                  class="mt-1 truncate text-xl font-semibold tracking-tight text-ink sm:text-2xl"
                >
                  {data.result.merchant}
                </h1>
                <p class="mt-1 truncate text-sm text-ink-muted">
                  {data.result.nama}
                </p>
              </div>
              <span
                class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold capitalize text-ink ring-1 ring-accent-line"
              >
                <span class="size-1.5 rounded-full bg-success" aria-hidden="true"
                ></span>
                {data.result.status}
              </span>
            </header>

            <div class="rounded-3xl border border-line bg-white p-3.5 sm:p-4">
              <img
                src={data.result.url}
                alt={imageAlt}
                class="mx-auto block h-auto max-h-[340px] w-auto max-w-full rounded-2xl"
                decoding="async"
              />
            </div>

            <dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="rounded-2xl border border-line bg-panel-strong/60 p-3.5">
                <dt
                  class="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted"
                >
                  NMID
                </dt>
                <dd
                  class="mt-1 break-all font-mono text-sm font-medium text-ink"
                >
                  {data.result.nmid}
                </dd>
              </div>
              <div class="rounded-2xl border border-line bg-panel-strong/60 p-3.5">
                <dt
                  class="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted"
                >
                  Reseller code
                </dt>
                <dd
                  class="mt-1 break-all font-mono text-sm font-medium text-ink"
                >
                  {data.reseller_code}
                </dd>
              </div>
            </dl>

            <Button
              class="h-auto w-full rounded-2xl py-3.5 text-sm font-semibold"
            >
              {#snippet render({ props })}
                <a
                  {...props}
                  href={qrUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open QRIS image
                </a>
              {/snippet}
            </Button>

            <p class="text-center text-[11px] text-ink-muted">
              Verified {data.date} UTC · accent from decryption key
            </p>
          </div>
        </article>
      {/if}
    </main>
  </div>
</div>
