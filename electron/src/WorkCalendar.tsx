import type { FocusAction } from "./Today";
import { useEffect, useMemo, useState } from "react";
import { AgentIcon, Icon } from "./Icons";
import { Overlay } from "./KeyboardTools";
import type { Task } from "./Tasks";
import type { CalendarActivity, CalendarActivityResult } from "./types";

function dayAt(start: number, offset: number) {
  const day = new Date(start);
  day.setDate(day.getDate() + offset);
  day.setHours(0, 0, 0, 0);
  return +day;
}

function weekStart(at: number) {
  return dayAt(at, -((new Date(at).getDay() + 6) % 7));
}

function monthStart(at: number, offset = 0) {
  const date = new Date(at);
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  date.setHours(0, 0, 0, 0);
  return +date;
}

function localDateTime(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const dayHeading = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const monthHeading = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const weekHeading = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const timeOfDay = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).at(-1) || folder;

export function WorkCalendar({ tasks, focusAction, onTask, onNewTask, onComplete, onReschedule, onActivity, onClose }: {
  tasks: Task[];
  focusAction: FocusAction;
  onTask: (id: string) => void;
  onNewTask: (remindAt: string) => void;
  onComplete: (id: string, completed: boolean) => boolean;
  onReschedule: (id: string, expected: string, remindAt: string, notifiedAt?: number) => boolean;
  onActivity: (activity: CalendarActivity) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<"month" | "week">("month");
  const [selected, setSelected] = useState(() => dayAt(Date.now(), 0));
  const [result, setResult] = useState<{ start: number; count: number; activity: CalendarActivityResult }>();
  const [error, setError] = useState<string>();
  const month = monthStart(selected);
  const start = weekStart(view === "month" ? month : selected);
  const daysInMonth = new Date(dayAt(monthStart(month, 1), -1)).getDate();
  const count = view === "month" ? 7 * Math.ceil((daysInMonth + (new Date(month).getDay() + 6) % 7) / 7) : 7;
  const period = `${start}:${count}`;
  const boundaries = useMemo(() => Array.from({ length: count + 1 }, (_, day) => dayAt(start, day)), [start, count]);
  const selectedDay = boundaries.indexOf(selected);
  const activity = result?.start === start && result.count === count ? result.activity : undefined;
  const today = dayAt(Date.now(), 0);
  const [rescheduling, setRescheduling] = useState<{ id: string; value: string }>();
  const [completedTask, setCompletedTask] = useState<Task>();
  const [moved, setMoved] = useState<{ task: Task; remindAt: string }>();
  const [scheduleError, setScheduleError] = useState("");

  function reschedule(task: Task, remindAt: string) {
    if (!task.remindAt || !remindAt || task.remindAt === remindAt || !Number.isFinite(Date.parse(remindAt))) return;
    if (!onReschedule(task.id, task.remindAt, remindAt)) {
      setScheduleError("Couldn’t reschedule this task.");
      return;
    }
    setRescheduling(undefined);
    setScheduleError("");
    setCompletedTask(undefined);
    setMoved({ task, remindAt });
  }

  function quickReminder(task: Task, days: number) {
    return localDateTime(dayAt(today, days)).slice(0, 10) + task.remindAt!.slice(10);
  }


  function move(offset: number) {
    if (view === "week") {
      setSelected(dayAt(selected, offset * 7));
      return;
    }
    const target = monthStart(selected, offset);
    const lastDay = new Date(dayAt(monthStart(target, 1), -1)).getDate();
    setSelected(dayAt(target, Math.min(lastDay, new Date(selected).getDate()) - 1));
  }
  const scheduled = tasks.flatMap((task) => {
    const at = task.remindAt ? Date.parse(task.remindAt) : NaN;
    return Number.isFinite(at) ? [{ task, at }] : [];
  }).sort((a, b) => a.at - b.at);
  const scheduledDays = boundaries.slice(0, -1).map((start, day) =>
    scheduled.filter(({ at }) => at >= start && at < boundaries[day + 1]));
  const projects = Map.groupBy(activity?.days[selectedDay] ?? [], (row) => row.cwd);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    let reading = false;
    let pending = false;
    async function load() {
      if (reading) { pending = true; return; }
      reading = true;
      try {
        const next = await window.runhuddle.calendarActivity(boundaries);
        if (active) {
          setResult({ start, count, activity: next });
          setError(undefined);
        }
      } catch {
        if (active) setError(period);
      } finally {
        reading = false;
        if (active && pending) {
          pending = false;
          void load();
        }
      }
    }
    const unsubscribe = window.runhuddle.onEvent((event) => {
      if (event.event === "history-index-updated") void load();
    });
    void load();
    return () => { active = false; unsubscribe(); };
  }, [boundaries, start, count, period, refresh]);

  return <Overlay label="Calendar" className="runhuddle-calendar" onClose={onClose}>
    <header className="calendar-header">
      <h2><Icon name="calendar" size={21} /> Calendar</h2>
      <button type="button" aria-label="Close calendar" onClick={onClose}><Icon name="close" /></button>
    </header>
    <div className="calendar-week-toolbar">
      <h3 aria-live="polite">{view === "month" ? monthHeading.format(month) : weekHeading.formatRange(start, boundaries[6])}</h3>
      <div className="calendar-navigation">
        <div className="calendar-view-toggle" role="group" aria-label="Calendar view">
          <button type="button" aria-pressed={view === "month"} onClick={() => setView("month")}>Month</button>
          <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>Week</button>
        </div>
        <button type="button" className="secondary" aria-label={`Previous ${view}`} onClick={() => move(-1)}>‹</button>
        <button type="button" className="secondary" data-overlay-focus onClick={() => setSelected(dayAt(Date.now(), 0))}>Today</button>
        <button type="button" className="secondary" aria-label={`Next ${view}`} onClick={() => move(1)}>›</button>
      </div>
    </div>
    <div className="calendar-content" data-view={view}>
      <div className="calendar-date-grid">
        {view === "month" && <div className="calendar-weekdays" aria-hidden="true">
          {boundaries.slice(0, 7).map((at) => <span key={at}>{weekday.format(at)}</span>)}
        </div>}
        <div className="calendar-week" data-view={view} role="group" aria-label={view === "month" ? "Days of the month" : "Days of the week"}>
          {boundaries.slice(0, -1).map((at, index) => {
            const date = new Date(at);
            const count = activity?.days[index]?.length ?? 0;
            const taskCount = scheduledDays[index].length;
            return <button type="button" key={at} aria-pressed={selected === at} aria-current={at === today ? "date" : undefined}
              data-outside={view === "month" && monthStart(at) !== month || undefined}
              onClick={() => setSelected(at)}
              aria-label={`${dayHeading.format(at)}, ${taskCount} scheduled ${taskCount === 1 ? "task" : "tasks"}${activity ? `, ${count} active ${count === 1 ? "session" : "sessions"}` : ""}`}>
              {view === "week" && <span>{weekday.format(at)}</span>}
              <strong>{date.getDate()}</strong>
              <small>{taskCount > 0 && <span data-kind="tasks">{taskCount} <span>{taskCount === 1 ? "task" : "tasks"}</span></span>}
                {count > 0 && <span data-kind="sessions">{count} <span>{count === 1 ? "session" : "sessions"}</span></span>}</small>
              {view === "month" && taskCount > 0 && <span className="calendar-cell-task" title={scheduledDays[index][0].task.title}>
                {scheduledDays[index][0].task.title}
              </span>}
            </button>;
          })}
        </div>
      </div>
      <section className="calendar-agenda" aria-label="Day agenda">
        <div className="calendar-agenda-heading">
          <h3>{dayHeading.format(selected)}</h3>
          <button type="button" className="secondary" onClick={() => {
            const reminder = new Date(selected);
            reminder.setHours(9, 0, 0, 0);
            onNewTask(localDateTime(+reminder));
          }}><Icon name="plus" size={15} /> New task</button>
        </div>
        <div className="calendar-agenda-columns">
          <section aria-label="Scheduled tasks">
            <h4>Scheduled tasks</h4>
            {scheduleError && <p role="alert">{scheduleError}</p>}
            {completedTask && <div className="calendar-reschedule-status" role="status">
              <span>Task marked done.</span>
              <button type="button" onClick={() => {
                if (onComplete(completedTask.id, false)) {
                  setCompletedTask(undefined);
                  setScheduleError("");
                } else setScheduleError("Couldn’t undo this change.");
              }}>Undo</button>
            </div>}
            {moved && <div className="calendar-reschedule-status" role="status">
              <span>Moved to {dayHeading.format(Date.parse(moved.remindAt))} at {timeOfDay.format(Date.parse(moved.remindAt))}.</span>
              <button type="button" onClick={() => {
                if (onReschedule(moved.task.id, moved.remindAt, moved.task.remindAt!, moved.task.notifiedAt)) {
                  setScheduleError("");
                  setMoved(undefined);
                } else setScheduleError("Couldn’t undo this change.");
              }}>Undo</button>
            </div>}
            {scheduledDays[selectedDay].length ? <ul>{scheduledDays[selectedDay].map(({ task, at }) => {
              const focus = focusAction({ kind: "task", id: task.id });
              return <li key={task.id}>
                <div className="calendar-task-row" data-completed={!!task.completed}>
                  <input type="checkbox" checked={!!task.completed}
                    aria-label={`${task.completed ? "Reopen" : "Mark done"} ${task.title}`}
                    onChange={(event) => {
                      const completed = event.currentTarget.checked;
                      if (!onComplete(task.id, completed)) {
                        setScheduleError("Couldn’t update this task.");
                        return;
                      }
                      setScheduleError("");
                      setMoved(undefined);
                      setCompletedTask(completed ? task : undefined);
                      if (rescheduling?.id === task.id) setRescheduling(undefined);
                    }} />
                  <button type="button" onClick={() => onTask(task.id)}>
                    <time dateTime={new Date(at).toISOString()}>{timeOfDay.format(at)}</time>
                    <strong>{task.title}</strong>
                    {task.completed && <small>Done</small>}
                  </button>
                  {!task.completed && <button type="button" className="calendar-reschedule-toggle"
                    aria-label={`${focus.label} · ${task.title}`} title={focus.label} disabled={focus.disabled}
                    onClick={focus.toggle}><Icon name="sun" size={15} /></button>}
                  {!task.completed && <button type="button" className="calendar-reschedule-toggle"
                    aria-label={`Reschedule ${task.title}`} aria-expanded={rescheduling?.id === task.id}
                    title="Reschedule task" onClick={() => {
                      setScheduleError("");
                      setRescheduling(rescheduling?.id === task.id ? undefined : { id: task.id, value: task.remindAt! });
                    }}><Icon name="calendar" size={15} /></button>}
                </div>
                {rescheduling?.id === task.id && <form className="calendar-reschedule" aria-label={`Reschedule ${task.title}`}
                  onSubmit={(event) => { event.preventDefault(); reschedule(task, rescheduling.value); }}>
                  <div className="calendar-reschedule-options">
                    <button type="button" disabled={quickReminder(task, 1) === task.remindAt}
                      onClick={() => reschedule(task, quickReminder(task, 1))}>Tomorrow</button>
                    <button type="button" disabled={quickReminder(task, 7) === task.remindAt}
                      onClick={() => reschedule(task, quickReminder(task, 7))}>Next week</button>
                  </div>
                  <label>Choose date and time
                    <input type="datetime-local" required value={rescheduling.value} onChange={(event) =>
                      setRescheduling({ id: task.id, value: event.target.value })} />
                  </label>
                  <button className="primary" disabled={!rescheduling.value || rescheduling.value === task.remindAt}>Move task</button>
                </form>}
              </li>;
            })}</ul> : <p>No scheduled tasks.</p>}
          </section>
          <section aria-label="Session activity">
            <h4>Session activity</h4>
            {error === period ? <p role="alert">Couldn’t load session activity. <button onClick={() => setRefresh((value) => value + 1)}>Retry</button></p>
              : !activity || activity.indexing ? <p role="status">Indexing recorded conversation activity…</p>
              : !projects.size && <p>No recorded activity.</p>}
            {activity?.incomplete && <p>Some conversations couldn’t be indexed.</p>}
            {[...projects].map(([folder, rows]) => <div className="calendar-project" key={folder}>
              <h5 title={folder}>{folderName(folder)}</h5>
              <ul>{rows.map((row) => <li key={row.provider + ":" + row.sessionID}>
                <button type="button" onClick={() => onActivity(row)}>
                  <AgentIcon agent={row.provider.toLowerCase()} />
                  <strong>{row.title}</strong>
                  <time dateTime={new Date(row.at).toISOString()}>{timeOfDay.format(row.at)}</time>
                </button>
              </li>)}</ul>
            </div>)}
          </section>
        </div>
      </section>
    </div>
  </Overlay>;
}
