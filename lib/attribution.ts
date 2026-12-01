const key = "pitchaudit-attribution";
export function rememberAttribution() {
  try {
    if (localStorage.getItem("pitchaudit-analytics") !== "allow") return;
    const params = new URLSearchParams(window.location.search);
    const tags = Object.fromEntries(
      [
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_term",
        "utm_content",
        "ref",
      ].flatMap((k) =>
        params.has(k) ? [[k, (params.get(k) || "").slice(0, 120)]] : [],
      ),
    );
    if (Object.keys(tags).length)
      sessionStorage.setItem(key, JSON.stringify(tags));
  } catch {}
}
export function readAttribution(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    if (localStorage.getItem("pitchaudit-analytics") !== "allow") return {};
    rememberAttribution();
    return JSON.parse(sessionStorage.getItem(key) || "{}");
  } catch {
    return {};
  }
}
