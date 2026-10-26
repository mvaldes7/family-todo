// Bottom-nav visibility (pure; unit tested).
const NO_NAV = ["/sign-in", "/onboarding", "/invite"];

export function showTabBar(signedIn: boolean, path: string | null): boolean {
  if (!signedIn) return false;
  const p = path ?? "";
  return !NO_NAV.some((x) => p === x || p.startsWith(x + "/"));
}
