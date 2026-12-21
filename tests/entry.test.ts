import { describe, expect, test } from "bun:test";
import {
  constants,
  createCipheriv,
  createHash,
  createHmac,
  generateKeyPairSync,
  publicEncrypt,
  randomBytes,
} from "node:crypto";
import middleware from "../middleware.ts";
import {
  ACCOUNT_PLACEHOLDER,
  AUTH_PLACEHOLDER,
  injectAccountHtml,
  injectAuthorizationHtml,
  resolveAccount,
} from "../server/entry.ts";

const template = `<!doctype html><html><head><meta name="daily-checkin-auth" content="${AUTH_PLACEHOLDER}" /></head><body><div id="app"></div></body></html>`;
const accountTemplate = `<!doctype html><html><head><meta name="daily-checkin-account" content="${ACCOUNT_PLACEHOLDER}" /></head><body><div id="app"></div></body></html>`;

const rawKey = Buffer.alloc(32, 0x33);
const keyPair = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
let entryEnv: Record<string, string> = {};

function makeSecretBlob(): string {
  const iv = randomBytes(16);
  const aesKey = Buffer.alloc(32);
  rawKey.copy(aesKey, 0, 0, Math.min(rawKey.length, 32));
  const cipher = createCipheriv("aes-256-cbc", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(keyPair.privateKey, "utf8"),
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

function entryAuthHeader(): string {
  const signature = publicEncrypt(
    {
      key: keyPair.publicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha1",
    },
    Buffer.from(
      JSON.stringify({
        idmember: "AGEN-02",
        token: "tok-fixture-secret",
        date: wibStamp(new Date()),
      }),
    ),
  ).toString("base64");
  return `ENC Key="${rawKey.toString("base64")}", Signature="${signature}"`;
}

entryEnv = {
  ENC_DECRYPTION_KEY_1: `036d99${makeSecretBlob()}`,
};

describe("entry handshake", () => {
  test("injects the ENC authorization into the meta tag with HTML escaping", () => {
    const header = `ENC Key="a&b<c>", Signature="x'y\\"z"`;
    const html = injectAuthorizationHtml(template, header);
    expect(html).not.toContain(AUTH_PLACEHOLDER);
    expect(html).toContain(
      'content="ENC Key=&quot;a&amp;b&lt;c&gt;&quot;, Signature=&quot;x&#39;y\\&quot;z&quot;"',
    );
  });

  test("leaves the placeholder when no header or only whitespace is provided", () => {
    expect(injectAuthorizationHtml(template, null)).toBe(template);
    expect(injectAuthorizationHtml(template, "   ")).toBe(template);
  });

  test("injects the decrypted account idmember into the account meta with HTML escaping", () => {
    const html = injectAccountHtml(accountTemplate, `AGEN-02&"<>`);
    expect(html).not.toContain(ACCOUNT_PLACEHOLDER);
    expect(html).toContain("content=\"AGEN-02&amp;&quot;&lt;&gt;\"");
    expect(injectAccountHtml(accountTemplate, null)).toBe(accountTemplate);
    expect(injectAccountHtml(accountTemplate, "   ")).toBe(accountTemplate);
  });

  test("resolves the account idmember only from valid fresh authorization", () => {
    const header = entryAuthHeader();
    expect(resolveAccount(header, entryEnv)).toBe("AGEN-02");
    expect(resolveAccount(null, entryEnv)).toBeNull();
    expect(resolveAccount("ENC Key=\"bad\"", entryEnv)).toBeNull();
    expect(resolveAccount(header, {})).toBeNull();
  });

  test("middleware rewrites root to the entry function", () => {
    const response = middleware(new Request("https://qris.example/"));
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://qris.example/api/entry",
    );
  });
});
