import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import {
  constants,
  createCipheriv,
  createHash,
  createHmac,
  generateKeyPairSync,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import qrisHandler from "../api/qris.ts";
import {
  AuthError,
  ConfigError,
  decryptAuthorization,
  parseConfiguredSecrets,
} from "../server/enc-auth.ts";

const rawKeyA = Buffer.alloc(32, 0x11);
const rawKeyB = Buffer.alloc(32, 0x22);

let publicKeyPem = "";
let privateKeyPem = "";
let secretBlobA = "";
let secretBlobB = "";
let configuredEnv: Record<string, string> = {};

function makeSecretBlob(rawKey: Buffer, pem: string): string {
  const iv = randomBytes(16);
  const aesKey = Buffer.alloc(32);
  rawKey.copy(aesKey, 0, 0, Math.min(rawKey.length, 32));
  const cipher = createCipheriv("aes-256-cbc", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(pem, "utf8"),
    cipher.final(),
  ]);
  const hmacKey = Buffer.from(
    createHash("sha512").update(rawKey).digest("hex"),
    "base64",
  );
  const mac = createHmac("sha3-512", hmacKey)
    .update(ciphertext)
    .digest();
  return Buffer.concat([iv, mac, ciphertext]).toString("base64");
}

function wibStamp(date: Date): string {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

function freshPayload(idmember = "AGEN-02") {
  return {
    idmember,
    token: "tok-fixture-secret",
    date: wibStamp(new Date()),
  };
}

function signPayload(payload: unknown): string {
  return publicEncrypt(
    {
      key: publicKeyPem,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha1",
    },
    Buffer.from(JSON.stringify(payload)),
  ).toString("base64");
}

function authHeader(
  rawKey: Buffer,
  signature: string,
  options: { signatureFirst?: boolean; loose?: boolean } = {},
): string {
  let keyValue = rawKey.toString("base64");
  let signatureValue = signature;
  if (options.loose) {
    keyValue = keyValue.replace(/=+$/, "");
    keyValue = `${keyValue.slice(0, 4)} ${keyValue.slice(4)}`;
    signatureValue = signatureValue.replace(/=+$/, "");
  }
  return options.signatureFirst
    ? `ENC Signature="${signatureValue}", Key="${keyValue}"`
    : `ENC Key="${keyValue}", Signature="${signatureValue}"`;
}

const sampleUpstream = {
  status: "success",
  result: {
    nama: "Rizki nasution",
    merchant: "AGEN BERKAH",
    status: "active",
    nmid: "ID2025420719986",
    url: "https://akunqu.com/akunqu/puskeswan/member_qris/abc/ID2025420719986_A01.png",
    unexpected: "must not leak",
  },
};

const savedEnv = {
  email: process.env.X_API_EMAIL,
  key: process.env.X_API_KEY,
  decryptionKey1: process.env.ENC_DECRYPTION_KEY_1,
  decryptionKey2: process.env.ENC_DECRYPTION_KEY_2,
  merchantId: process.env.X_MERCHANT_ID,
};
const originalFetch = globalThis.fetch;

let fetchCalls: {
  url: string;
  method: string | undefined;
  headers: Headers;
}[] = [];

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

function setConfiguredEnv(): void {
  process.env.X_API_EMAIL = "test@example.com";
  process.env.X_API_KEY = "test-api-key";
  process.env.ENC_DECRYPTION_KEY_1 = configuredEnv.ENC_DECRYPTION_KEY_1;
  process.env.ENC_DECRYPTION_KEY_2 = configuredEnv.ENC_DECRYPTION_KEY_2;
  delete process.env.X_MERCHANT_ID;
}

function mockUpstream(makeResponse: () => Response | Promise<Response>): void {
  globalThis.fetch = (async (input, init) => {
    fetchCalls.push({
      url: String(input),
      method: init?.method,
      headers: new Headers(init?.headers),
    });
    return makeResponse();
  }) as typeof fetch;
}

beforeAll(() => {
  const pair = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  publicKeyPem = pair.publicKey;
  privateKeyPem = pair.privateKey;
  secretBlobA = makeSecretBlob(rawKeyA, privateKeyPem);
  secretBlobB = makeSecretBlob(rawKeyB, privateKeyPem);
  configuredEnv = {
    ENC_DECRYPTION_KEY_1: `036d99${secretBlobA}`,
    ENC_DECRYPTION_KEY_2: `272D3E${secretBlobB}`,
  };
});

afterEach(() => {
  restoreEnv("X_API_EMAIL", savedEnv.email);
  restoreEnv("X_API_KEY", savedEnv.key);
  restoreEnv("ENC_DECRYPTION_KEY_1", savedEnv.decryptionKey1);
  restoreEnv("ENC_DECRYPTION_KEY_2", savedEnv.decryptionKey2);
  restoreEnv("X_MERCHANT_ID", savedEnv.merchantId);
  globalThis.fetch = originalFetch;
  fetchCalls = [];
});

describe("ENC authorization", () => {
  test("parses color-prefixed secrets from numbered env vars and rejects malformed config", () => {
    const parsed = parseConfiguredSecrets(configuredEnv);
    expect(parsed.map((secret) => secret.color)).toEqual([
      "#036d99",
      "#272d3e",
    ]);
    const numericOrder = parseConfiguredSecrets({
      ENC_DECRYPTION_KEY_10: `036d99${secretBlobA}`,
      ENC_DECRYPTION_KEY_2: `272d3e${secretBlobB}`,
    });
    expect(numericOrder.map((secret) => secret.color)).toEqual([
      "#272d3e",
      "#036d99",
    ]);

    expect(() => parseConfiguredSecrets({})).toThrow(ConfigError);
    expect(() =>
      parseConfiguredSecrets({ ENC_DECRYPTION_KEY_1: "036d99not-base64!" }),
    ).toThrow(ConfigError);
    expect(() =>
      parseConfiguredSecrets({ ENC_DECRYPTION_KEY_1: `12345${secretBlobA}` }),
    ).toThrow(ConfigError);
    expect(() =>
      parseConfiguredSecrets({
        ENC_DECRYPTION_KEY_1: `036d99${secretBlobA},272d3e${secretBlobB}`,
      }),
    ).toThrow(ConfigError);
    expect(() =>
      parseConfiguredSecrets({ ENC_DECRYPTION_KEY_0: `036d99${secretBlobA}` }),
    ).toThrow(ConfigError);
    expect(
      parseConfiguredSecrets({
        ENC_DECRYPTION_KEY_1: `036d99${secretBlobA}`,
        ENC_DECRYPTION_KEY_10: `272d3e${secretBlobB}`,
      }).map((secret) => secret.color),
    ).toEqual(["#036d99", "#272d3e"]);
  });

  test("selects the color of the matching secret and tolerates loose header base64", () => {
    const now = new Date("2026-12-21T10:00:00Z");
    const payload = {
      idmember: "AGEN-01",
      token: "tok-secret",
      date: wibStamp(now),
    };
    const header = authHeader(rawKeyA, signPayload(payload), {
      signatureFirst: true,
      loose: true,
    });
    const result = decryptAuthorization(header, parseConfiguredSecrets(configuredEnv), now);
    expect(result.color).toBe("#036d99");
    expect(result.payload).toMatchObject(payload);
  });

  test("returns the second secret's color when only the second secret matches", () => {
    const now = new Date("2026-12-21T10:00:00Z");
    const payload = {
      idmember: "AGEN-02",
      token: "tok-secret",
      date: wibStamp(now),
    };
    const header = authHeader(rawKeyB, signPayload(payload));
    const result = decryptAuthorization(header, parseConfiguredSecrets(configuredEnv), now);
    expect(result.color).toBe("#272d3e");
  });

  test("parses payload date as Asia/Jakarta local time (UTC+7)", () => {
    const now = new Date("2026-12-21T10:00:00Z");
    const secrets = parseConfiguredSecrets(configuredEnv);
    const payload = {
      idmember: "AGEN-01",
      token: "tok-secret",
      date: "2026-12-21 17:00:00",
    };
    expect(
      decryptAuthorization(
        authHeader(rawKeyA, signPayload(payload)),
        secrets,
        now,
      ).color,
    ).toBe("#036d99");

    const utcLookalike = { ...payload, date: "2026-12-21 10:00:00" };
    expect(() =>
      decryptAuthorization(
        authHeader(rawKeyA, signPayload(utcLookalike)),
        secrets,
        now,
      ),
    ).toThrow(AuthError);
  });

  test("rejects malformed, tampered, stale and incomplete authorization", () => {
    const now = new Date("2026-12-21T10:00:00Z");
    const basePayload = {
      idmember: "AGEN-01",
      token: "tok-secret",
      date: wibStamp(now),
    };
    const secrets = parseConfiguredSecrets(configuredEnv);
    const validSignature = signPayload(basePayload);

    expect(() =>
      decryptAuthorization("Bearer nope", secrets, now),
    ).toThrow(AuthError);
    expect(() =>
      decryptAuthorization(
        authHeader(randomBytes(32), validSignature),
        secrets,
        now,
      ),
    ).toThrow(AuthError);

    const tampered = Buffer.from(validSignature, "base64");
    tampered[0] ^= 0xff;
    expect(() =>
      decryptAuthorization(
        authHeader(rawKeyB, tampered.toString("base64")),
        secrets,
        now,
      ),
    ).toThrow(AuthError);

    const stale = {
      ...basePayload,
      date: wibStamp(new Date(now.getTime() - 301_000)),
    };
    expect(() =>
      decryptAuthorization(
        authHeader(rawKeyB, signPayload(stale)),
        secrets,
        now,
      ),
    ).toThrow(AuthError);

    const missingToken = { ...basePayload, token: "   " };
    expect(() =>
      decryptAuthorization(
        authHeader(rawKeyB, signPayload(missingToken)),
        secrets,
        now,
      ),
    ).toThrow(AuthError);
  });
});

describe("GET /api/qris", () => {
  test("calls upstream with the decrypted idmember and returns themed payload", async () => {
    setConfiguredEnv();
    mockUpstream(() => Response.json(sampleUpstream));
    const payload = freshPayload("AGEN-02");
    const request = new Request("https://qris.example/api/qris", {
      headers: {
        Authorization: authHeader(rawKeyB, signPayload(payload)),
      },
    });

    const response = await qrisHandler.fetch(request);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    expect(fetchCalls).toHaveLength(1);
    const call = fetchCalls[0];
    expect(call.url).toBe(
      "https://portalmitra.akunqu.com/api/plugins/qris/corporate?user=AGEN-02",
    );
    expect(call.method).toBe("GET");
    expect(call.headers.get("content-type")).toBe("application/json");
    expect(call.headers.get("x-api-email")).toBe("test@example.com");
    expect(call.headers.get("x-api-key")).toBe("test-api-key");
    expect(call.headers.get("x-merchant-id")).toBe("AGEN-02");

    const body = await response.json();
    expect(body).toEqual({
      reseller_code: "AGEN-02",
      date: payload.date,
      theme: { color: "#272d3e" },
      result: {
        nama: "Rizki nasution",
        merchant: "AGEN BERKAH",
        status: "active",
        nmid: "ID2025420719986",
        url: "https://akunqu.com/akunqu/puskeswan/member_qris/abc/ID2025420719986_A01.png",
      },
    });
    expect(JSON.stringify(body)).not.toContain(payload.token);
    expect(JSON.stringify(body)).not.toContain("must not leak");
  });

  test("uses X_MERCHANT_ID override for upstream while returning decrypted reseller code", async () => {
    setConfiguredEnv();
    process.env.X_MERCHANT_ID = "MERCHANT-FIXED";
    mockUpstream(() => Response.json(sampleUpstream));
    const payload = freshPayload("AGEN-02");
    const request = new Request("https://qris.example/api/qris", {
      headers: {
        Authorization: authHeader(rawKeyB, signPayload(payload)),
      },
    });

    const response = await qrisHandler.fetch(request);
    expect(response.status).toBe(200);
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0].url).toBe(
      "https://portalmitra.akunqu.com/api/plugins/qris/corporate?user=AGEN-02",
    );
    expect(fetchCalls[0].headers.get("x-merchant-id")).toBe("MERCHANT-FIXED");
    const body = await response.json();
    expect(body.reseller_code).toBe("AGEN-02");
  });

  test("refuses missing or invalid authorization without calling upstream", async () => {
    setConfiguredEnv();
    mockUpstream(() => Response.json(sampleUpstream));

    const missing = await qrisHandler.fetch(
      new Request("https://qris.example/api/qris"),
    );
    expect(missing.status).toBe(401);
    expect(fetchCalls).toHaveLength(0);

    const invalid = await qrisHandler.fetch(
      new Request("https://qris.example/api/qris", {
        headers: { Authorization: "ENC nope" },
      }),
    );
    expect(invalid.status).toBe(401);
    expect((await invalid.json()).reason).toBe("malformed_header");
    expect(fetchCalls).toHaveLength(0);
  });

  test("returns 500 when numbered decryption keys are missing or invalid", async () => {
    setConfiguredEnv();
    delete process.env.ENC_DECRYPTION_KEY_1;
    delete process.env.ENC_DECRYPTION_KEY_2;
    mockUpstream(() => Response.json(sampleUpstream));
    const request = new Request("https://qris.example/api/qris");

    let response = await qrisHandler.fetch(request);
    expect(response.status).toBe(500);
    expect((await response.json()).reason).toBe("encryption_keys_missing");

    process.env.ENC_DECRYPTION_KEY_1 = `036d99${secretBlobA}`;
    process.env.ENC_DECRYPTION_KEY_2 = "036d99not-base64!";
    response = await qrisHandler.fetch(request);
    expect(response.status).toBe(500);
    expect((await response.json()).reason).toBe("encryption_keys_invalid");
    expect(fetchCalls).toHaveLength(0);
  });

  test("returns 500 when required secrets are missing", async () => {
    setConfiguredEnv();
    delete process.env.X_API_KEY;
    mockUpstream(() => Response.json(sampleUpstream));

    const response = await qrisHandler.fetch(
      new Request("https://qris.example/api/qris", {
        headers: {
          Authorization: authHeader(
            rawKeyB,
            signPayload(freshPayload()),
          ),
        },
      }),
    );
    expect(response.status).toBe(500);
    expect((await response.json()).reason).toBe("missing_upstream_credentials");
    expect(fetchCalls).toHaveLength(0);
  });

  test("returns 502 when upstream fails or returns an invalid image URL", async () => {
    setConfiguredEnv();
    const request = () =>
      new Request("https://qris.example/api/qris", {
        headers: {
          Authorization: authHeader(
            rawKeyB,
            signPayload(freshPayload()),
          ),
        },
      });

    mockUpstream(() => new Response("upstream failed", { status: 503 }));
    expect((await qrisHandler.fetch(request())).status).toBe(502);

    fetchCalls = [];
    mockUpstream(() =>
      Response.json({
        ...sampleUpstream,
        result: { ...sampleUpstream.result, url: "javascript:alert(1)" },
      }),
    );
    expect((await qrisHandler.fetch(request())).status).toBe(502);
  });

  test("rejects non-GET methods", async () => {
    const response = await qrisHandler.fetch(
      new Request("https://qris.example/api/qris", { method: "POST" }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    expect((await response.json()).reason).toBe("method_not_allowed");
    expect(fetchCalls).toHaveLength(0);
  });
});
