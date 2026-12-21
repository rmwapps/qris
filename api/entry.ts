import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  injectAccountHtml,
  injectAuthorizationHtml,
  resolveAccount,
} from "../server/entry.js";

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return new Response("method not allowed", {
        status: 405,
        headers: { Allow: "GET", "Cache-Control": "no-store" },
      });
    }

    let template: string;
    try {
      template = await readFile(
        join(process.cwd(), "dist", "index.html"),
        "utf8",
      );
    } catch {
      return new Response("entry template unavailable", {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const authorization = request.headers.get("authorization");
    const html = injectAccountHtml(
      injectAuthorizationHtml(template, authorization),
      resolveAccount(authorization, process.env),
    );
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        Vary: "Authorization",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
};
