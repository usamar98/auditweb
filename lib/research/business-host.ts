// Company profile links are allowed as attributed evidence. These hosts are not
// input sources for automated business research without a licensed integration.
const profileHosts = [
  "reddit.com",
  "redd.it",
  "x.com",
  "twitter.com",
  "t.co",
  "linkedin.com",
  "lnkd.in",
  "upwork.com",
  "fiverr.com",
  "wa.me",
  "whatsapp.com",
  "facebook.com",
  "fb.com",
  "fb.me",
  "instagram.com",
  "tiktok.com",
  "youtube.com",
  "youtu.be",
];
export function isBusinessResearchHost(url: URL) {
  const hostname = url.hostname.replace(/\.$/, "");
  return !profileHosts.some(
    (host) => hostname === host || hostname.endsWith("." + host),
  );
}

// Directory and map pages are evidence, not the business's own website.
export function isBusinessWebsite(url: URL) {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host === "sites.google.com" && url.pathname !== "/") return true;
  return (
    isBusinessResearchHost(url) &&
    !/(^|\.)(?:google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})|goo\.gl|maps\.app\.goo\.gl|overturemaps\.org|openstreetmap\.org|linktr\.ee|yelp\.com|maps\.apple\.com)$/.test(
      host,
    )
  );
}
