export const SITE_ORIGIN = "https://sitetopitch.com";
export const BRAND = "SiteToPitch";

export function siteUrl(path: string) {
  return new URL(path, SITE_ORIGIN).href;
}

export function isSearchableDeployment() {
  const target = process.env.VERCEL_TARGET_ENV || process.env.VERCEL_ENV;
  if (target) return target === "production";
  return (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") === SITE_ORIGIN
  );
}
