import test from "node:test";
import assert from "node:assert/strict";
import { createTaskReminders } from "../main/task-reminders.mjs";

test("task reminders deliver once per schedule and cancel when completed", () => {
  let now = 1000;
  let pending;
  const alerts = [];
  const dismissed = [];
  const reminders = createTaskReminders({
    now: () => now,
    setTimer(fn, delay) { pending = { fn, delay }; return pending; },
    clearTimer() { pending = undefined; },
    show({ at }) { alerts.push(at); return () => dismissed.push(at); },
  });
  const task = { id: "task", title: "Check release", at: 2000, delivered: false };
  reminders.update([task]);
  assert.equal(pending.delay, 1000);
  assert.deepEqual(alerts, []);
  now = 2000;
  pending.fn();
  reminders.update([task]);
  assert.deepEqual(alerts, [2000]);
  reminders.update([{ ...task, at: 3000 }]);
  assert.deepEqual(dismissed, [2000]);
  reminders.update([]);
  assert.equal(pending, undefined);
  now = 3500;
  reminders.update([{ ...task, at: 3000 }, { ...task, id: "already delivered", delivered: true }]);
  assert.deepEqual(alerts, [2000, 3000]);
  reminders.close();
});
