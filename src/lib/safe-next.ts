/** A same-site path to go to after sign-in; anything else becomes /chat. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return "/chat";
  if (/^\/(login|signup)\b/.test(next)) return "/chat";
  return next.slice(0, 500);
}
