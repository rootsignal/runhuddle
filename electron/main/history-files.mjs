import path from "node:path";

export const fileResultLimit = 20;
const extensions = "pdf|docx?|xlsx?|pptx?|odt|ods|odp|rtf|md|markdown|txt|csv|tsv|png|jpe?g|webp|gif";
const suffix = new RegExp(`\\.(?:${extensions})$`, "i");
const plainPath = new RegExp(`(?:^|[\\s(])([\\w.~%/\\\\:-]+\\.(?:${extensions}))(?=$|[\\s),;:!?]|\\.(?:\\s|$))`, "gi");

export function isSearchableFile(file) {
  const name = path.win32.basename(file);
  return name.lastIndexOf(".") > 0 && suffix.test(name);
}

export function fileMatches(session, text, words, offset, fingerprint, results) {
  function add(raw, label = "") {
    if (results.size >= fileResultLimit) return;
    let file = raw.trim().replace(/^<|>$/g, "").replace(/(?:#L\d+(?:-L\d+)?|:\d+(?::\d+)?)$/i, "");
    try { file = decodeURIComponent(file); } catch {}
    if (!isSearchableFile(file) || file.length > 4096 || /[\x00-\x1f\x7f]/.test(file) ||
        /^(?:[a-z][a-z\d+.-]*:\/\/|sandbox:|~)/i.test(file)) return;
    const comparable = `${file} ${label}`.toLowerCase();
    if (!words.every((word) => comparable.includes(word))) return;
    const key = path.resolve(session.cwd || ".", file);
    if (results.has(key)) return;
    results.set(key, {
      ...session, file, snippet: file, anchor: { offset, fingerprint, textOffset: 0 },
    });
  }
  const prose = text.replace(/\[([^\]\n]+)\]\((<[^>\n]+>|[^\s)]+)\)/g, (_match, label, target) => {
    add(target, label);
    return " ";
  }).replace(/`([^`\n]+)`/g, (_match, target) => {
    add(target);
    return " ";
  }).replace(/https?:\/\/[^\s<>]+/gi, " ");
  for (const match of prose.matchAll(plainPath)) add(match[1]);
}
