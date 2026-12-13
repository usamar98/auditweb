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
  return !profileHosts.some(
    (host) => url.hostname === host || url.hostname.endsWith("." + host),
  );
}
