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
  const ACCOUNT_PLACEHOLDER = "__DAILY_CHECKIN_ACCOUNT__";
  const CACHE_STORAGE_KEY = "qris-payloads";
  const LEGACY_CACHE_STORAGE_KEY = "qris-payload";
  const LAST_ACCOUNT_STORAGE_KEY = "qris-last-account";
  const CACHE_TTL_MS = 6 * 24 * 60 * 60 * 1000;
  const LEGACY_AUTH_STORAGE_KEY = "qris-enc-auth";
  const REGISTER_URL =
    "https://portalmitra.akunqu.com/api/qris-pendaftaran/c9411d6beac6b676955c6e92f25405840afe/?newbrowser=ok";

  let phase = $state<"loading" | "ready" | "error">("loading");
  let data = $state<QrisView | null>(null);
  let qrImageLoaded = $state(false);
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
  const qrLink = $derived.by(() => {
    if (!data) return "";
    const link = new URL(data.result.url);
    link.searchParams.set("newbrowser", "ok");
    return link.toString();
  });
  const imageAlt = $derived(
    data
      ? `QRIS ${data.result.merchant} untuk ${data.result.nama}`
      : "Kode QRIS",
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

  function isGestureTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(".gesture-target") !== null;
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!isGestureTarget(event.target)) return;
    clearHoldTimer();
    holdTimer = setTimeout(() => {
      holdTimer = null;
      toggleDevMeta();
    }, 700);
  }

  function handleWindowPointerUp(event: PointerEvent): void {
    if (!isGestureTarget(event.target) || holdTimer === null) return;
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
    if (isGestureTarget(event.target)) event.preventDefault();
  }

  function inspectAccountMeta(): string {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="daily-checkin-account"]',
    );
    const raw = meta?.content.trim() ?? "";
    return raw && raw !== ACCOUNT_PLACEHOLDER ? raw : "";
  }

  function inspectAuthMeta(): { authorization: string; debug: string } {
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="daily-checkin-auth"]',
    );
    if (!meta) {
      return { authorization: "", debug: "tag meta: tidak ada" };
    }
    const raw = meta.content.trim();
    if (!raw) {
      return { authorization: "", debug: "tag meta: kosong" };
    }
    if (raw === AUTH_PLACEHOLDER) {
      return {
        authorization: "",
        debug: "tag meta: placeholder (handshake belum berjalan)",
      };
    }
    const scheme = raw.startsWith("ENC ") ? "skema ENC" : "skema tidak dikenal";
    return {
      authorization: raw,
      debug: `tag meta: ada (${scheme}, ${raw.length} karakter)`,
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

  interface CacheEntry {
    payload: QrisView;
    lastUsedAt: number;
  }

  function isValidCacheEntry(
    value: unknown,
    idmember: string,
    now: number,
  ): value is CacheEntry {
    if (typeof value !== "object" || value === null) return false;
    const entry = value as Record<string, unknown>;
    const lastUsedAt = entry.lastUsedAt;
    return (
      typeof lastUsedAt === "number" &&
      Number.isFinite(lastUsedAt) &&
      lastUsedAt <= now &&
      now - lastUsedAt < CACHE_TTL_MS &&
      isQrisView(entry.payload) &&
      entry.payload.reseller_code === idmember
    );
  }

  function writeCache(cache: Map<string, CacheEntry>): void {
    try {
      if (cache.size === 0) {
        localStorage.removeItem(CACHE_STORAGE_KEY);
        return;
      }
      localStorage.setItem(
        CACHE_STORAGE_KEY,
        JSON.stringify(Object.fromEntries(cache)),
      );
    } catch {
      // Storage can be unavailable; the screen still works for this load.
    }
  }

  function readCache(): Map<string, CacheEntry> {
    const cache = new Map<string, CacheEntry>();
    const now = Date.now();
    let dirty = false;
    try {
      try {
        const raw = localStorage.getItem(CACHE_STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (
            typeof parsed !== "object" ||
            parsed === null ||
            Array.isArray(parsed)
          ) {
            dirty = true;
          } else {
            for (const [idmember, value] of Object.entries(parsed)) {
              if (
                idmember.trim() !== "" &&
                isValidCacheEntry(value, idmember, now)
              ) {
                cache.set(idmember, value);
              } else {
                dirty = true;
              }
            }
          }
        }
      } catch {
        dirty = true;
      }

      const legacyRaw = localStorage.getItem(LEGACY_CACHE_STORAGE_KEY);
      if (legacyRaw !== null) {
        dirty = true;
        localStorage.removeItem(LEGACY_CACHE_STORAGE_KEY);
        try {
          const legacy: unknown = JSON.parse(legacyRaw);
          const payload =
            typeof legacy === "object" && legacy !== null
              ? (legacy as Record<string, unknown>).payload
              : undefined;
          const idmember = isQrisView(payload) ? payload.reseller_code : "";
          if (idmember && isValidCacheEntry(legacy, idmember, now)) {
            const existing = cache.get(idmember);
            if (
              !existing ||
              (legacy as CacheEntry).lastUsedAt > existing.lastUsedAt
            ) {
              cache.set(idmember, legacy as CacheEntry);
            }
          }
        } catch {
          // Invalid legacy cache is dropped.
        }
      }

      if (dirty) writeCache(cache);
    } catch {
      return new Map();
    }
    return cache;
  }

  function touchCache(
    cache: Map<string, CacheEntry>,
    payload: QrisView,
  ): void {
    cache.set(payload.reseller_code, {
      payload,
      lastUsedAt: Date.now(),
    });
    writeCache(cache);
  }

  function latestCacheEntry(
    cache: Map<string, CacheEntry>,
  ): CacheEntry | null {
    let latest: CacheEntry | null = null;
    for (const entry of cache.values()) {
      if (!latest || entry.lastUsedAt > latest.lastUsedAt) latest = entry;
    }
    return latest;
  }

  function readLastAccount(): string {
    try {
      return sessionStorage.getItem(LAST_ACCOUNT_STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  }

  function rememberLastAccount(idmember: string): void {
    try {
      sessionStorage.setItem(LAST_ACCOUNT_STORAGE_KEY, idmember);
    } catch {
      // Storage can be unavailable; the screen still works for this load.
    }
  }

  async function load(): Promise<void> {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    phase = "loading";
    failure = null;
    data = null;
    qrImageLoaded = false;

    const inspected = inspectAuthMeta();
    const authorization = inspected.authorization;
    const account = inspectAccountMeta();
    const baseDebug = [
      inspected.debug,
      `jalur halaman: ${window.location.pathname}`,
    ];
    debugLines = baseDebug;
    try {
      sessionStorage.removeItem(LEGACY_AUTH_STORAGE_KEY);
      sessionStorage.removeItem(LEGACY_CACHE_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors.
    }
    const cache = readCache();
    let cached: CacheEntry | undefined;
    if (authorization) {
      if (account) cached = cache.get(account);
    } else {
      const lastAccount = readLastAccount();
      if (lastAccount) cached = cache.get(lastAccount);
      if (!cached) {
        cached = latestCacheEntry(cache) ?? undefined;
      }
    }
    if (cached) {
      touchCache(cache, cached.payload);
      rememberLastAccount(cached.payload.reseller_code);
      data = cached.payload;
      phase = "ready";
      controller = null;
      debugLines = [
        ...baseDebug,
        "sumber data: cache lokal",
        `warna tema: ${cached.payload.theme.color}`,
        `tanggal auth: ${cached.payload.date} WIB`,
      ];
      return;
    }
    if (!authorization) {
      failure = fail(
        "Belum terdaftar",
        "Akun ini belum terdaftar untuk QRIS. Daftar terlebih dahulu, lalu buka kembali halaman ini untuk menampilkan QRIS Anda.",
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
          `status api: ${response.status}`,
          `alasan api: ${reason}`,
        ];
        if (response.status === 401 || response.status === 502) {
          failure = fail(
            "Belum terdaftar",
            "Akun ini belum terdaftar untuk QRIS. Daftar terlebih dahulu, lalu buka kembali halaman ini untuk menampilkan QRIS Anda.",
            "register",
          );
        } else if (response.status === 500) {
          failure = fail(
            "QRIS tidak tersedia",
            "QRIS ini tidak dapat ditampilkan saat ini. Coba lagi nanti.",
            null,
          );
        } else {
          failure = fail(
            "QRIS tidak tersedia",
            "QRIS ini tidak dapat dimuat ulang. Coba lagi sebentar lagi.",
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
          "status api: 200",
          "bentuk respons: tidak valid",
        ];
        failure = fail(
          "QRIS tidak tersedia",
          "QRIS ini tidak dapat ditampilkan. Coba lagi sebentar lagi.",
          "retry",
        );
        phase = "error";
        return;
      }

      touchCache(cache, payload);
      rememberLastAccount(payload.reseller_code);
      data = payload;
      phase = "ready";
      debugLines = [
        ...baseDebug,
        "status api: 200",
        `warna tema: ${payload.theme.color}`,
        `tanggal auth: ${payload.date} WIB`,
      ];
    } catch {
      if (current.signal.aborted) return;
      debugLines = [...baseDebug, "status api: gangguan jaringan"];
      failure = fail(
        "Masalah koneksi",
        "Periksa koneksi Anda dan coba lagi.",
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
  <div class="app-frame">
    <main class="app-main">
      {#if phase === "loading"}
        <article class="qr-sheet" aria-busy="true" aria-live="polite">
          <div class="sheet-head">
            <h1 class="merchant-name loading-title gesture-target">Menyiapkan QRIS Anda</h1>
          </div>
          <div class="qr-stage">
            <div class="qr-label">
              <img
                src="/qris-placeholder.webp"
                alt=""
                class="qr-image"
                width="832"
                height="1171"
                decoding="async"
                fetchpriority="high"
              />
            </div>
          </div>
        </article>
      {:else if phase === "error" && failure}
        {#if failure.action === "register"}
          <section class="qr-sheet" role="alert">
            <div class="sheet-head">
              <h1 class="merchant-name loading-title gesture-target">
                {failure.title}
              </h1>
              <p class="note-copy">{failure.message}</p>
            </div>
            <div class="qr-stage" aria-hidden="true">
              <div class="qr-label">
                <img
                  src="/qris-placeholder.webp"
                  alt=""
                  class="qr-image"
                  width="832"
                  height="1171"
                  decoding="async"
                  fetchpriority="high"
                />
              </div>
            </div>
            <div class="sheet-actions">
              <Button class="dose-button">
                {#snippet render({ props })}
                  <a
                    {...props}
                    href={REGISTER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Daftar QRIS (membuka tab baru)"
                  >
                    Daftar QRIS
                  </a>
                {/snippet}
              </Button>
            </div>
          </section>
        {:else}
          <section class="note-sheet" role="alert">
            <h1 class="note-title gesture-target">{failure.title}</h1>
            <p class="note-copy">{failure.message}</p>
            {#if failure.action === "retry"}
              <div class="note-actions">
                <Button
                  onclick={load}
                  pendingAnnouncement="Menyiapkan QRIS Anda"
                  class="dose-button"
                >
                  Coba lagi
                </Button>
              </div>
            {/if}
          </section>
        {/if}
      {:else if data}
        <article class="qr-sheet" aria-labelledby="merchant-name">
          <div class="sheet-head">
            <h1 id="merchant-name" class="merchant-name gesture-target">
              {data.result.merchant}
            </h1>
            <p class="owner-name">{data.result.nama}</p>
          </div>

          <div class="qr-stage">
            <div class="qr-label">
              {#if !qrImageLoaded}
                <img
                  src="/qris-placeholder.webp"
                  alt=""
                  class="qr-image"
                  width="832"
                  height="1171"
                  decoding="async"
                  fetchpriority="high"
                />
              {/if}
              <img
                src={data.result.url}
                alt={imageAlt}
                class={{
                  "qr-image": true,
                  "qr-image--pending": !qrImageLoaded,
                }}
                decoding="async"
                fetchpriority="high"
                onload={() => (qrImageLoaded = true)}
              />
            </div>
          </div>

          <dl class="sheet-details">
            <div class="detail-row">
              <dt>NMID</dt>
              <dd>{data.result.nmid}</dd>
            </div>
            <div class="detail-row detail-row--fees">
              <dt>Biaya QRIS</dt>
              <dd>
                <ul class="fee-list">
                  <li><span>Rp0 – Rp99.000</span><span>0% (Gratis)</span></li>
                  <li><span>Rp100.000 – Rp499.000</span><span>0,3%</span></li>
                  <li><span>Rp500.000 ke atas</span><span>0,7%</span></li>
                </ul>
              </dd>
            </div>
          </dl>

          <div class="sheet-actions">
            <Button class="dose-button">
              {#snippet render({ props })}
                <a
                  {...props}
                  href={qrLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Buka gambar QRIS (membuka tab baru)"
                >
                  Buka gambar QRIS
                </a>
              {/snippet}
            </Button>
          </div>
        </article>
      {/if}
    </main>

    {#if devMetaOpen}
      <aside class="developer-meta" aria-label="Metadata pengembang">
        <div class="developer-meta-head">
          <h2 class="developer-meta-title">Metadata pengembang</h2>
          <span class="developer-meta-hint">
            Tahan judul atau ketuk lima kali untuk menyembunyikan
          </span>
        </div>
        <pre>{debugLines.length > 0 ? debugLines.join("\n") : "Belum ada metadata pengembang."}</pre>
      </aside>
    {/if}
  </div>
</div>
