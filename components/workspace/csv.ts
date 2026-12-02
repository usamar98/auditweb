export type ImportRow = {
  url: string;
  name?: string;
  industry?: string;
  location?: string;
  contact?: string;
};
export function parseCsvTable(raw: string): string[][] {
  const lines: string[][] = [];
  let line: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') {
      if (quoted && raw[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ",") {
      line.push(value.trim());
      value = "";
    } else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && raw[i + 1] === "\n") i++;
      line.push(value.trim());
      if (line.some(Boolean)) lines.push(line);
      line = [];
      value = "";
    } else value += c;
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  line.push(value.trim());
  if (line.some(Boolean)) lines.push(line);
  return lines;
}
export function csvRows(raw: string): ImportRow[] {
  const lines = parseCsvTable(raw);
  const header = lines
    .shift()
    ?.map((s) => s.toLowerCase().replace(/^\uFEFF/, ""));
  if (!header?.some((c) => c === "url" || c === "website"))
    throw new Error("Include a url or website column in your CSV.");
  const urlIndex = header.includes("url")
    ? header.indexOf("url")
    : header.indexOf("website");
  return lines.map((values) => ({
    url: values[urlIndex],
    name: values[header.indexOf("name")],
    industry: values[header.indexOf("industry")],
    location: values[header.indexOf("location")],
    contact: values[header.indexOf("contact")],
  }));
}
