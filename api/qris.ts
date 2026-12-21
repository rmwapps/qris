import {
  AuthError,
  ConfigError,
  decryptAuthorization,
  parseConfiguredSecrets,
} from "../server/enc-auth.js";

const UPSTREAM_URL =
  "https://portalmitra.akunqu.com/api/plugins/qris/corporate";
const UPSTREAM_TIMEOUT_MS = 8000;

class UpstreamError extends Error {}

interface QrisResult {
  nama: string;
  merchant: string;
  status: string;
  nmid: string;
  url: string;
}

function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function requiredString(
  record: Record<string, unknown>,
  key: string,
): string {
  const value = record[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new UpstreamError();
  }
  return value;
}

function parseUpstreamResponse(value: unknown): QrisResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new UpstreamError();
  }
  const envelope = value as Record<string, unknown>;
  if (envelope.status !== "success") {
    throw new UpstreamError();
  }
  const result = envelope.result;
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    throw new UpstreamError();
  }
  const record = result as Record<string, unknown>;
  const qr: QrisResult = {
    nama: requiredString(record, "nama"),
    merchant: requiredString(record, "merchant"),
    status: requiredString(record, "status"),
    nmid: requiredString(record, "nmid"),
    url: requiredString(record, "url"),
  };

  let imageUrl: URL;
  try {
    imageUrl = new URL(qr.url);
  } catch {
    throw new UpstreamError();
  }
  if (imageUrl.protocol !== "https:") {
    throw new UpstreamError();
  }
  return qr;
}

async function lookupQris(
  merchantId: string,
  email: string,
  apiKey: string,
  userId: string,
): Promise<QrisResult> {
  let response: Response;
  try {
    const upstreamUrl = new URL(UPSTREAM_URL);
    upstreamUrl.searchParams.set("user", userId);
    response = await fetch(upstreamUrl, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "X-API-Email": email,
        "X-Merchant-ID": merchantId,
        "X-API-Key": apiKey,
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    throw new UpstreamError();
  }

  if (!response.ok) {
    throw new UpstreamError();
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new UpstreamError();
  }
  return parseUpstreamResponse(body);
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return jsonResponse(
        405,
        { error: "method not allowed", reason: "method_not_allowed" },
        { Allow: "GET" },
      );
    }

    const email = process.env.X_API_EMAIL;
    const apiKey = process.env.X_API_KEY;
    let secrets;
    try {
      if (!email || !apiKey) {
        throw new ConfigError(
          "missing upstream credentials",
          "missing_upstream_credentials",
        );
      }
      secrets = parseConfiguredSecrets(process.env);
    } catch (error) {
      return jsonResponse(500, {
        error: "server is not configured",
        reason: error instanceof ConfigError ? error.code : "config_invalid",
      });
    }

    let authorized;
    try {
      authorized = decryptAuthorization(
        request.headers.get("authorization"),
        secrets,
      );
    } catch (error) {
      if (error instanceof AuthError) {
        return jsonResponse(401, {
          error: "unauthorized",
          reason: error.code,
        });
      }
      return jsonResponse(500, {
        error: "server is not configured",
        reason: "auth_unavailable",
      });
    }

    let result: QrisResult;
    try {
      // Optional fixed X-Merchant-ID; otherwise use the decrypted reseller code.
      const merchantId =
        process.env.X_MERCHANT_ID?.trim() || authorized.payload.idmember;
      result = await lookupQris(
        merchantId,
        email,
        apiKey,
        authorized.payload.idmember,
      );
    } catch {
      return jsonResponse(502, {
        error: "qr lookup failed",
        reason: "upstream_failed",
      });
    }

    return jsonResponse(200, {
      reseller_code: authorized.payload.idmember,
      date: authorized.payload.date,
      theme: { color: authorized.color },
      result,
    });
  },
};
