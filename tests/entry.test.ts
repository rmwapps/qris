import { describe, expect, test } from "bun:test";
import middleware from "../middleware.ts";
import { AUTH_PLACEHOLDER, injectAuthorizationHtml } from "../server/entry.ts";

const template = `<!doctype html><html><head><meta name="daily-checkin-auth" content="${AUTH_PLACEHOLDER}" /></head><body><div id="app"></div></body></html>`;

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

  test("middleware rewrites root to the entry function", () => {
    const response = middleware(new Request("https://qris.example/"));
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://qris.example/api/entry",
    );
  });
});
