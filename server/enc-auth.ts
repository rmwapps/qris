import {
  constants,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  privateDecrypt,
  timingSafeEqual,
} from "node:crypto";

const IV_BYTES = 16;
const HMAC_BYTES = 64;
const AES_KEY_BYTES = 32;
const MAX_AUTH_AGE_SECONDS = 300;
const AUTH_LOCAL_OFFSET = "+07:00";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const KEY_VAR_PREFIX = "ENC_DECRYPTION_KEY_";

export class ConfigError extends Error {
  readonly code: string;

  constructor(message: string, code: string = "config_invalid") {
    super(message);
    this.name = "ConfigError";
    this.code = code;
  }
}

export class AuthError extends Error {
  readonly code: string;

  constructor(message: string, code: string = "invalid_authorization") {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

export interface ConfiguredSecret {
  color: string;
  iv: Buffer;
  expectedHmac: Buffer;
  ciphertext: Buffer;
}

export interface AuthorizedPayload {
  idmember: string;
  token: string;
  date: string;
  [key: string]: unknown;
}

export interface AuthorizedResult {
  payload: AuthorizedPayload;
  color: string;
}

function decodeBase64(value: string, strict: boolean): Buffer {
  if (strict) {
    const normalized = value.trim();
    if (
      normalized.length === 0 ||
      normalized.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        normalized,
      )
    ) {
      throw new Error("invalid base64");
    }
    return Buffer.from(normalized, "base64");
  }

  const compact = value.replace(/\s+/g, "");
  const match = /^([A-Za-z0-9+/]*)(={0,2})$/.exec(compact);
  if (!match || match[1].length % 4 === 1) {
    throw new Error("invalid base64");
  }
  const body = match[1];
  const existingPadding = match[2].length;
  if (existingPadding > 0 && (body.length + existingPadding) % 4 !== 0) {
    throw new Error("invalid base64");
  }
  return Buffer.from(
    body + "=".repeat((4 - (body.length % 4)) % 4),
    "base64",
  );
}

export function parseConfiguredSecrets(
  env: Record<string, string | undefined>,
): ConfiguredSecret[] {
  const entries: { index: number; name: string; raw: string | undefined }[] = [];
  for (const name of Object.keys(env)) {
    if (!name.startsWith(KEY_VAR_PREFIX)) continue;
    const suffix = name.slice(KEY_VAR_PREFIX.length);
    if (!/^[1-9]\d*$/.test(suffix)) {
      throw new ConfigError(`invalid ${name}`, "encryption_keys_invalid");
    }
    entries.push({ index: Number(suffix), name, raw: env[name] });
  }
  entries.sort((a, b) => a.index - b.index);
  if (entries.length === 0) {
    throw new ConfigError(
      "ENC_DECRYPTION_KEY_1 is not set",
      "encryption_keys_missing",
    );
  }

  const secrets: ConfiguredSecret[] = [];
  for (const entry of entries) {
    const raw = entry.raw?.trim();
    if (!raw || raw.includes(",")) {
      throw new ConfigError(
        `invalid ${entry.name} entry`,
        "encryption_keys_invalid",
      );
    }
    const match = /^([0-9a-fA-F]{6})([A-Za-z0-9+/]+={0,2})$/.exec(raw);
    if (!match) {
      throw new ConfigError(
        `invalid ${entry.name} entry`,
        "encryption_keys_invalid",
      );
    }

    let blob: Buffer;
    try {
      blob = decodeBase64(match[2], true);
    } catch {
      throw new ConfigError(
        `invalid ${entry.name} entry`,
        "encryption_keys_invalid",
      );
    }

    // Brand secret blob: 16-byte IV, 64-byte HMAC, then AES-CBC ciphertext.
    if (blob.length <= IV_BYTES + HMAC_BYTES) {
      throw new ConfigError("invalid brand secret", "brand_secret_invalid");
    }
    const ciphertext = blob.subarray(IV_BYTES + HMAC_BYTES);
    if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) {
      throw new ConfigError("invalid brand secret", "brand_secret_invalid");
    }

    secrets.push({
      color: `#${match[1].toLowerCase()}`,
      iv: blob.subarray(0, IV_BYTES),
      expectedHmac: blob.subarray(IV_BYTES, IV_BYTES + HMAC_BYTES),
      ciphertext,
    });
  }
  return secrets;
}

function parseAuthorizationHeader(header: string | null): {
  key: Buffer;
  signature: Buffer;
} {
  if (!header || !header.startsWith("ENC ")) {
    throw new AuthError("unsupported authorization scheme", "unsupported_scheme");
  }

  const rest = header.slice(4);
  const field = (name: string): string => {
    const match = new RegExp(`(?:^|[\\s,])${name}="([^"]*)"`).exec(rest);
    if (!match) {
      throw new AuthError("malformed authorization header", "malformed_header");
    }
    return match[1];
  };

  let key: Buffer;
  let signature: Buffer;
  try {
    key = decodeBase64(field("Key"), false);
    signature = decodeBase64(field("Signature"), false);
  } catch {
    throw new AuthError("malformed authorization header", "malformed_header");
  }
  if (key.length === 0 || signature.length === 0) {
    throw new AuthError("malformed authorization header", "malformed_header");
  }
  return { key, signature };
}

function validatePayload(value: unknown): AuthorizedPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AuthError("invalid payload", "invalid_payload");
  }
  const record = value as Record<string, unknown>;
  const { idmember, token, date } = record;
  if (
    typeof idmember !== "string" ||
    idmember.trim() === "" ||
    typeof token !== "string" ||
    token.trim() === "" ||
    typeof date !== "string" ||
    !DATE_PATTERN.test(date)
  ) {
    throw new AuthError("invalid payload", "invalid_payload");
  }
  return record as AuthorizedPayload;
}

function isFresh(date: string, now: Date): boolean {
  // Parent handshakes stamp payload.date in Asia/Jakarta local time (WIB, UTC+7).
  // Vercel runs in UTC, so parse with the explicit offset instead of local time.
  const timestamp = Date.parse(
    `${date.replace(" ", "T")}${AUTH_LOCAL_OFFSET}`,
  );
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return Math.abs(now.getTime() - timestamp) <= MAX_AUTH_AGE_SECONDS * 1000;
}

export function decryptAuthorization(
  header: string | null,
  secrets: ConfiguredSecret[],
  now: Date = new Date(),
): AuthorizedResult {
  const { key, signature } = parseAuthorizationHeader(header);

  // Everluck-compatible derivation: SHA-512 -> lowercase hex -> base64 decode.
  const hmacKey = Buffer.from(
    createHash("sha512").update(key).digest("hex"),
    "base64",
  );
  const aesKey = Buffer.alloc(AES_KEY_BYTES);
  key.copy(aesKey, 0, 0, Math.min(key.length, AES_KEY_BYTES));

  const matched = secrets.find((candidate) => {
    const mac = createHmac("sha3-512", hmacKey)
      .update(candidate.ciphertext)
      .digest();
    return (
      mac.length === candidate.expectedHmac.length &&
      timingSafeEqual(mac, candidate.expectedHmac)
    );
  });
  if (!matched) {
    throw new AuthError("invalid authorization", "key_mismatch");
  }

  let privateKeyPem: string;
  try {
    const decipher = createDecipheriv("aes-256-cbc", aesKey, matched.iv);
    privateKeyPem = Buffer.concat([
      decipher.update(matched.ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new AuthError("invalid authorization", "decrypt_failed");
  }

  let payload: AuthorizedPayload;
  try {
    const privateKey = createPrivateKey(privateKeyPem);
    const plaintext = privateDecrypt(
      {
        key: privateKey,
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: "sha1",
      },
      signature,
    );
    payload = validatePayload(JSON.parse(plaintext.toString("utf8")));
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("invalid authorization", "decrypt_failed");
  }

  if (!isFresh(payload.date, now)) {
    throw new AuthError("stale authorization", "stale_authorization");
  }
  return { payload, color: matched.color };
}
