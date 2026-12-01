import test from "node:test";
import assert from "node:assert/strict";
import { taskCalendar } from "../main/task-calendar.mjs";

const task = {
  id: "11111111-2222-4333-8444-555555555555",
  title: "Check café, notes; and \\ paths",
  at: Date.parse("2026-07-14T09:00:00-05:00"),
};

test("calendar export keeps the reminder instant and only shares the task subject", () => {
  const calendar = taskCalendar({ ...task, description: "private transcript", folder: "private project" }, 0);
  assert.match(calendar, /DTSTART:20260714T140000Z\r\n/);
  assert.match(calendar, /SUMMARY:Check café\\, notes\\; and \\\\ paths\r\n/);
  assert.match(calendar, /TRIGGER:PT0M\r\n/);
  assert.doesNotMatch(calendar, /private/);
});

test("calendar export folds UTF-8 subjects and rejects invalid timestamps", () => {
  const title = "📅".repeat(100) + "\nEND:VEVENT";
  const calendar = taskCalendar({ ...task, title }, 0);
  assert.ok(calendar.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.ok(calendar.replace(/\r\n /g, "").includes("SUMMARY:" + title.replace("\n", "\\n")));
  assert.throws(() => taskCalendar({ ...task, at: NaN }), /valid reminder/);
});
