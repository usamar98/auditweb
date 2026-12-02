export function proposalLinkToken(input: string) {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return /^\/p\/([\w-]{43})\/?$/.exec(url.pathname)?.[1] || null;
  } catch {
    return null;
  }
}

export function phoneDraftUrl(
  channel: "WhatsApp" | "SMS",
  phone: string,
  message: string,
) {
  const trimmed = phone.trim();
  const number = trimmed.replace(/[ ().-]/g, "");
  const query = new URLSearchParams({
    [channel === "SMS" ? "body" : "text"]: message,
  })
    .toString()
    .replaceAll("+", "%20");
  if (!trimmed && channel === "WhatsApp") return "https://wa.me/?" + query;
  if (!/^\+[1-9]\d{1,14}$/.test(number)) return null;
  return channel === "WhatsApp"
    ? "https://wa.me/" + number.slice(1) + "?" + query
    : "sms:" + number + "?" + query;
}
