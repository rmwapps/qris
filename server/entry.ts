export const AUTH_PLACEHOLDER = "__DAILY_CHECKIN_AUTH__";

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
