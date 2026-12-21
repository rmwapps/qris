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
    action: "retry" | "register" | null;
  }

  const AUTH_PLACEHOLDER = "__DAILY_CHECKIN_AUTH__";
  const REGISTER_URL =
    "https://portalmitra.akunqu.com/api/qris-pendaftaran/c9411d6beac6b676955c6e92f25405840afe/?newbrowser=ok";

  let phase = $state<"loading" | "ready" | "error">("loading");
  let data = $state<QrisView | null>(null);
  let failure = $state<LoadFailure | null>(null);
  let controller: AbortController | null = null;
  let devMetaOpen = $state(false);
  let debugLines = $state<string[]>([]);
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let tapResetTimer: ReturnType<typeof setTimeout> | null = null;
  let tapCount = 0;

  const accent = $derived(data?.theme.color ?? null);
  const pageStyle = $derived(accent ? `--key-accent: ${accent};` : undefined);
  const accentInk = $derived(inkForAccent(accent));
  const qrUrl = $derived(data?.result.url ?? "");
  const imageAlt = $derived(
    data
      ? `QRIS ${data.result.merchant} untuk ${data.result.nama}`
      : "QRIS code",
  );

  function inkForAccent(hex: string | null): "paper" | "ink" {
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return "paper";
    const linear = (offset: number) => {
      const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    };
    const luminance =
      0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
    const withPaper = (0.93 + 0.05) / (luminance + 0.05);
    const withInk = (luminance + 0.05) / (0.012 + 0.05);
    return withPaper >= withInk ? "paper" : "ink";
  }

  function clearHoldTimer(): void {
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function clearTapReset(): void {
    if (tapResetTimer !== null) {
      clearTimeout(tapResetTimer);
      tapResetTimer = null;
    }
  }

  function toggleDevMeta(): void {
    devMetaOpen = !devMetaOpen;
  }

  function isWordmarkTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(".wordmark") !== null;
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!isWordmarkTarget(event.target)) return;
    clearHoldTimer();
    holdTimer = setTimeout(() => {
      holdTimer = null;
      toggleDevMeta();
    }, 700);
  }

  function handleWindowPointerUp(event: PointerEvent): void {
    if (!isWordmarkTarget(event.target) || holdTimer === null) return;
    clearHoldTimer();
    tapCount += 1;
    clearTapReset();
    if (tapCount >= 5) {
      tapCount = 0;
      toggleDevMeta();
      return;
    }
    tapResetTimer = setTimeout(() => {
      tapCount = 0;
      tapResetTimer = null;
    }, 2000);
  }

  function handleWindowPointerCancel(): void {
    clearHoldTimer();
  }

  function handleWindowContextMenu(event: MouseEvent): void {
    if (isWordmarkTarget(event.target)) event.preventDefault();
  }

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
    action: LoadFailure["action"],
  ): LoadFailure {
    return { title, message, action };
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
    debugLines = baseDebug;
    if (!authorization) {
      failure = fail(
        "Not registered yet",
        "This account is not registered for QRIS yet. Register first, then reopen this page to present your QRIS.",
        "register",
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
        debugLines = [
          ...baseDebug,
          `api status: ${response.status}`,
          `api reason: ${reason}`,
        ];
        if (response.status === 401) {
          failure = fail(
            "Not registered yet",
            "This account is not registered for QRIS yet. Register first, then reopen this page to present your QRIS.",
            "register",
          );
        } else if (response.status === 500) {
          failure = fail(
            "QRIS unavailable",
            "This QRIS cannot be displayed right now. Try again later.",
            null,
          );
        } else {
          failure = fail(
            "QRIS unavailable",
            "This QRIS could not be refreshed. Try again in a moment.",
            "retry",
          );
        }
        phase = "error";
        return;
      }

      const payload: unknown = await response.json();
      if (current.signal.aborted) return;
      if (!isQrisView(payload)) {
        debugLines = [
          ...baseDebug,
          "api status: 200",
          "response shape: invalid",
        ];
        failure = fail(
          "QRIS unavailable",
          "This QRIS could not be displayed. Try again in a moment.",
          "retry",
        );
        phase = "error";
        return;
      }

      data = payload;
      phase = "ready";
      debugLines = [
        ...baseDebug,
        "api status: 200",
        `theme color: ${payload.theme.color}`,
        `auth date: ${payload.date} WIB`,
      ];
    } catch {
      if (current.signal.aborted) return;
      debugLines = [...baseDebug, "api status: network error"];
      failure = fail(
        "Connection problem",
        "Check your connection and try again.",
        "retry",
      );
      phase = "error";
    } finally {
      if (controller === current) controller = null;
    }
  }

  onMount(() => {
    void load();
  });
  onDestroy(() => {
    controller?.abort();
    clearHoldTimer();
    clearTapReset();
  });
</script>

<svelte:window
  onpointerdown={handleWindowPointerDown}
  onpointerup={handleWindowPointerUp}
  onpointercancel={handleWindowPointerCancel}
  oncontextmenu={handleWindowContextMenu}
/>

<div
  class="qr-themed app-shell"
  style={pageStyle}
  data-accent-ink={accentInk}
>
  <div class="window-light" aria-hidden="true"></div>

  <div class="app-frame">
    <header class="app-header">
      <span class="wordmark">QRIS</span>
      <span class="header-note">Present to pay</span>
    </header>

    <main class="app-main">
      {#if phase === "loading"}
        <section class="note-sheet" aria-busy="true" aria-live="polite">
          <h1 class="note-title">Preparing your QRIS</h1>
          <div class="loading-body" aria-hidden="true">
            <div class="loading-image"></div>
            <div class="loading-line"></div>
            <div class="loading-line loading-line--short"></div>
          </div>
        </section>
      {:else if phase === "error" && failure}
        <section class="note-sheet" role="alert">
          <h1 class="note-title">{failure.title}</h1>
          <p class="note-copy">{failure.message}</p>
          {#if failure.action === "retry"}
            <div class="note-actions">
              <Button
                onclick={load}
                pendingAnnouncement="Preparing your QRIS"
                class="dose-button"
              >
                Try again
              </Button>
            </div>
          {:else if failure.action === "register"}
            <div class="note-actions">
              <Button class="dose-button">
                {#snippet render({ props })}
                  <a
                    {...props}
                    href={REGISTER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Register for QRIS (opens in a new tab)"
                  >
                    Register for QRIS
                  </a>
                {/snippet}
              </Button>
            </div>
          {/if}
        </section>
      {:else if data}
        <article class="qr-sheet" aria-labelledby="merchant-name">
          <div class="sheet-head">
            <div class="status-row">
              <h1 id="merchant-name" class="merchant-name">
                {data.result.merchant}
              </h1>
              <span class="status-stamp">{data.result.status}</span>
            </div>
            <p class="owner-name">{data.result.nama}</p>
          </div>

          <div class="qr-stage">
            <div class="qr-label">
              <img
                src={data.result.url}
                alt={imageAlt}
                class="qr-image"
                decoding="async"
                fetchpriority="high"
              />
              <div class="qr-stub">Scan to pay</div>
            </div>
          </div>

          <dl class="sheet-details">
            <div class="detail-row">
              <dt>NMID</dt>
              <dd>{data.result.nmid}</dd>
            </div>
            <div class="detail-row">
              <dt>Reseller code</dt>
              <dd>{data.reseller_code}</dd>
            </div>
          </dl>

          <div class="sheet-actions">
            <Button class="dose-button">
              {#snippet render({ props })}
                <a {...props} href={qrUrl} target="_blank" rel="noreferrer">
                  Open QRIS image
                </a>
              {/snippet}
            </Button>
          </div>
        </article>
      {/if}
    </main>

    {#if devMetaOpen}
      <aside class="developer-meta" aria-label="Developer metadata">
        <div class="developer-meta-head">
          <h2 class="developer-meta-title">Developer metadata</h2>
          <span class="developer-meta-hint">
            Hold the wordmark or tap it five times to hide
          </span>
        </div>
        <pre>{debugLines.length > 0 ? debugLines.join("\n") : "No developer metadata yet."}</pre>
      </aside>
    {/if}
  </div>
</div>
