import {
  decryptAuthorization,
  parseConfiguredSecrets,
} from "./enc-auth.js";

export const AUTH_PLACEHOLDER = "__DAILY_CHECKIN_AUTH__";
export const ACCOUNT_PLACEHOLDER = "__DAILY_CHECKIN_ACCOUNT__";

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function injectAuthorizationHtml(
  template: string,
  authorization: string | null,
): string {
  if (!authorization || authorization.trim() === "") {
    return template;
  }
  const escaped = authorization.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
  return template.replaceAll(AUTH_PLACEHOLDER, escaped);
}

export function injectAccountHtml(
  template: string,
  account: string | null,
): string {
  if (!account || account.trim() === "") {
    return template;
  }
  const escaped = account.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
  return template.replaceAll(ACCOUNT_PLACEHOLDER, escaped);
}

export function resolveAccount(
  authorization: string | null,
  env: Record<string, string | undefined>,
): string | null {
  if (!authorization || authorization.trim() === "") return null;
  try {
    const secrets = parseConfiguredSecrets(env);
    return decryptAuthorization(authorization, secrets).payload.idmember;
  } catch {
    return null;
  }
}
