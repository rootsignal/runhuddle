export function createTaskReminders({ show, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const reminders = new Map();
  let timer;
  function arm() {
    clearTimer(timer);
    timer = undefined;
    const current = now();
    let next = Infinity;
    for (const reminder of reminders.values()) {
      if (reminder.attempted) continue;
      if (reminder.at > current) {
        next = Math.min(next, reminder.at);
        continue;
      }
      reminder.attempted = true;
      reminder.dismiss = show(reminder);
    }
    if (next < Infinity) timer = setTimer(arm, Math.min(next - current, 60_000));
  }
  return {
    update(rows) {
      const wanted = new Set();
      for (const row of rows) {
        wanted.add(row.id);
        const previous = reminders.get(row.id);
        if (previous?.at === row.at) {
          previous.title = row.title;
          if (row.delivered) previous.attempted = true;
          continue;
        }
        previous?.dismiss?.();
        reminders.set(row.id, { ...row, attempted: row.delivered });
      }
      for (const [id, row] of reminders) {
        if (wanted.has(id)) continue;
        reminders.delete(id);
        row.dismiss?.();
      }
      arm();
    },
    refresh: arm,
    close() { this.update([]); },
  };
}
