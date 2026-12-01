function escapeText(value) {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[,;]/g, "\\$&");
}

function foldLine(line) {
  let folded = "";
  let bytes = 0;
  for (const character of line) {
    const length = Buffer.byteLength(character);
    if (bytes + length > 75) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += character;
    bytes += length;
  }
  return folded;
}

const utcDateTime = (at) => new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

export function taskCalendar({ id, title, at } = {}, now = Date.now()) {
  if (typeof id !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id) ||
      typeof title !== "string" || !title.trim() || title.length > 240 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(title) ||
      !Number.isSafeInteger(at) || at <= 0 || at >= Date.UTC(10000, 0, 1))
    throw Error("Choose a valid reminder date and time to export.");

  const subject = escapeText(title.trim());
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//RunHuddle//Task Reminders//EN",
    "BEGIN:VEVENT",
    "UID:" + id + "@runhuddle",
    "DTSTAMP:" + utcDateTime(now),
    "DTSTART:" + utcDateTime(at),
    "SUMMARY:" + subject,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:PT0M",
    "DESCRIPTION:" + subject,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(foldLine).join("\r\n") + "\r\n";
}
