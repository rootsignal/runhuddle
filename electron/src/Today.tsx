import { useEffect, useRef, useState } from "react";
import { AgentIcon, Icon } from "./Icons";
import { Overlay } from "./KeyboardTools";
import type { Task } from "./Tasks";
import type { InboxEntry, Session } from "./types";

const key = (row: Pick<Session, "provider" | "sessionID">) => row.provider + ":" + row.sessionID;
const projectName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) || path;
const dayText = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" });
const timeText = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export type FocusItem = { kind: "task" | "session"; id: string };
export type FocusAction = (item: FocusItem) => { label: string; disabled: boolean; toggle: () => void };

export function Today({ focus, onFocusChange, onSaveCheckpoints, tasks, sessions, inbox, nextSteps, connected, openDaily, onOpenDaily, onNewTask, onCalendar, onTask, onSession, onReview, onResume, onClose }: {
  focus: FocusItem[];
  onFocusChange: (items: FocusItem[]) => void;
  onSaveCheckpoints: (items: { item: FocusItem; note: string }[]) => void;
  tasks: Task[];
  sessions: Session[];
  inbox: InboxEntry[];
  nextSteps: Record<string, { next: string }>;
  connected: boolean;
  openDaily: boolean;
  onOpenDaily: (enabled: boolean) => void;
  onNewTask: () => void;
  onCalendar: () => void;
  onTask: (id: string) => void;
  onSession: (row: Session) => void;
  onReview: (id: string) => Promise<unknown>;
  onResume: (row: Session) => Promise<void>;
  onClose: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [checkpoints, setCheckpoints] = useState<Record<string, string>>();
  const [checkpointSaved, setCheckpointSaved] = useState(false);
  const [focusPicker, setFocusPicker] = useState(false);
  const [focusQuery, setFocusQuery] = useState("");
  const focusTrigger = useRef<HTMLButtonElement>(null);
  function closeFocusPicker() {
    setFocusPicker(false);
    setFocusQuery("");
    requestAnimationFrame(() => focusTrigger.current?.focus());
  }

  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 30_000);
    window.addEventListener("focus", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const tomorrow = new Date(midnight);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const due = tasks.flatMap((task) => {
    const at = task.remindAt ? Date.parse(task.remindAt) : NaN;
    return !task.completed && at < +tomorrow ? [{ task, at }] : [];
  }).sort((a, b) => a.at - b.at);
  const inputs = new Set(inbox.filter((entry) => entry.kind === "input").map(key));
  const waiting = sessions.filter((row) => row.terminalId && (row.state === "needsInput" || inputs.has(key(row))));
  const byKey = new Map(sessions.map((row) => [key(row), row]));
  const reviews = inbox.flatMap((entry) => {
    const row = byKey.get(key(entry));
    return entry.kind === "completion" && row ? [{ entry, row }] : [];
  }).sort((a, b) => b.entry.createdAt - a.entry.createdAt);
  const pickup = sessions.filter((row) => !row.terminalId && (row.closedAt || nextSteps[key(row)]?.next?.trim()))
    .sort((a, b) => (b.closedAt || b.updated * 1000) - (a.closedAt || a.updated * 1000)).slice(0, 6);

  const caughtUp = !waiting.length && !due.length && !reviews.length;
  const picked = new Set(pickup.map(key));
  const recent = caughtUp ? sessions.filter((row) => row.updated > 0 && !picked.has(key(row)))
    .sort((a, b) => b.updated - a.updated).slice(0, 4) : [];

  async function act(id: string, action: () => Promise<unknown>, close = false) {
    if (pending) return;
    setPending(id);
    setError("");
    try {
      await action();
      if (close) onClose();
    } catch {
      setError(close ? "Couldn’t resume this conversation." : "Couldn’t mark this reply reviewed.");
    } finally {
      setPending("");
    }
  }

  const focused = new Set(focus.map((item) => item.kind + ":" + item.id));
  const taskByID = new Map(tasks.map((task) => [task.id, task]));
  const availableTasks = tasks.filter((task) => !task.completed && !focused.has("task:" + task.id));
  const availableSessions = [...sessions].filter((row) => !focused.has("session:" + key(row)))
    .sort((a, b) => Number(!!b.terminalId) - Number(!!a.terminalId) || b.updated - a.updated);
  const terms = focusQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text: string) => terms.every((term) => text.toLowerCase().includes(term));
  const focusGroups = [
    { label: "Open tasks", rows: availableTasks.filter((task) => matches(task.title + " " + (task.folder ?? ""))).map((task) => ({
      item: { kind: "task" as const, id: task.id }, title: task.title, detail: task.folder ? projectName(task.folder) : undefined, provider: undefined,
    })) },
    { label: "Sessions", rows: availableSessions.filter((row) => matches(`${row.title} ${row.cwd} ${row.provider}`)).map((row) => ({
      item: { kind: "session" as const, id: key(row) }, title: row.title, detail: `${projectName(row.cwd)} · ${row.terminalId ? "Live" : "Saved"}`, provider: row.provider,
    })) },
  ];
  const focusRows = focus.map((item) => {
    const task = item.kind === "task" ? taskByID.get(item.id) : undefined;
    const session = item.kind === "session" ? byKey.get(item.id) : undefined;
    return { item, task, session, title: task?.title ?? session?.title ?? "Unavailable item",
      note: (task?.checkpoint ?? (session ? nextSteps[item.id]?.next : undefined)) ?? "" };
  });
  const unfinished = focusRows.filter(({ task, session }) => (task && !task.completed) || session);
  const checkpointKey = (item: FocusItem) => item.kind + ":" + item.id;
  const first = focusRows.findIndex(({ task, session }) => (task && !task.completed) || (session && (session.terminalId || connected)));

  return <Overlay label="Today" className="runhuddle-today" onClose={onClose}>
    <header>
      <div><h2><Icon name="sun" size={21} /> Today</h2><p>{dayText.format(now)}</p></div>
      <div className="today-header-actions">
        <button type="button" className="secondary" onClick={onCalendar}><Icon name="calendar" size={15} /> Calendar</button>
        <button type="button" className="primary" onClick={onNewTask}><Icon name="plus" size={15} /> New task</button>
        <button type="button" aria-label="Close Today" onClick={onClose}><Icon name="close" /></button>
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    <section className="today-focus" aria-label="My focus">
      <div className="today-focus-heading">
        <h3>My focus</h3>
        <div className="today-focus-actions">
        {!!unfinished.length && <button type="button" className="secondary" aria-expanded={!!checkpoints}
          onClick={() => {
            setFocusPicker(false);
            setFocusQuery("");
            setCheckpointSaved(false);
            setCheckpoints(checkpoints ? undefined : Object.fromEntries(unfinished.map(({ item, note }) => [checkpointKey(item), note])));
          }}>Wrap up</button>}
        <button ref={focusTrigger} type="button" className="secondary today-focus-add" aria-expanded={focusPicker}
          disabled={focus.length >= 3 || (!availableTasks.length && !availableSessions.length)}
          onClick={() => {
            if (focusPicker) closeFocusPicker();
            else { setCheckpoints(undefined); setFocusPicker(true); }
          }}>
          <Icon name="plus" size={15} /> Add to focus
        </button>
        </div>
      </div>
      {checkpoints && <form className="today-checkpoints" aria-label="Wrap up" onSubmit={(event) => {
        event.preventDefault();
        try {
          onSaveCheckpoints(unfinished.flatMap(({ item, note }) => {
            const draft = checkpoints[checkpointKey(item)]?.trim();
            return draft !== undefined && draft !== note ? [{ item, note: draft }] : [];
          }));
          setCheckpoints(undefined);
          setCheckpointSaved(true);
          setError("");
        } catch {
          setError("Couldn’t save your checkpoints.");
        }
      }}>
        {unfinished.map(({ item, title, note }, index) => <label key={checkpointKey(item)}>
          <span>{title}</span>
          <input autoFocus={index === 0} aria-label={`Checkpoint for ${title}`} maxLength={300}
            placeholder="Where should you pick up?"
            value={checkpoints[checkpointKey(item)] ?? note}
            onChange={(event) => setCheckpoints({ ...checkpoints, [checkpointKey(item)]: event.target.value })} />
        </label>)}
        <footer><button type="button" onClick={() => setCheckpoints(undefined)}>Cancel</button>
          <button type="submit" className="primary">Save checkpoints</button></footer>
      </form>}
      {checkpointSaved && <p role="status">Checkpoints saved.</p>}
      {focusPicker && <div className="today-focus-picker" role="group" aria-label="Choose a focus item"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            closeFocusPicker();
          }
        }}>
        <input type="search" autoFocus aria-label="Search tasks and sessions" placeholder="Search tasks, sessions, or projects"
          value={focusQuery} onChange={(event) => setFocusQuery(event.target.value)} />
        <div className="today-focus-results">
          {focusGroups.every(({ rows }) => !rows.length) && <p>No matching tasks or sessions.</p>}
          {focusGroups.map(({ label, rows }) => rows.length > 0 && <section key={label} aria-label={label}>
            <h4>{label}</h4>
            {rows.slice(0, terms.length ? 20 : 5).map(({ item, title, detail, provider }) =>
              <button type="button" className="today-item" key={item.id} onClick={() => {
                onFocusChange([...focus, item]);
                closeFocusPicker();
              }}>
                {provider ? <AgentIcon agent={provider.toLowerCase()} /> : <Icon name="check" size={16} />}
                <span className="today-item-copy"><strong title={title}>{title}</strong>{detail && <small>{detail}</small>}</span>
                <Icon name="plus" size={14} />
              </button>)}
          </section>)}
        </div>
      </div>}
      {!focusRows.length && !focusPicker && <p>Choose up to three tasks or sessions to come back to.</p>}
      {!!focusRows.length && !checkpoints && <ol>{focusRows.map(({ item, task, session, title, note }, index) => {
        const canContinue = (task && !task.completed) || (session && (session.terminalId || connected));
        return <li key={item.kind + ":" + item.id}>
          {session ? <AgentIcon agent={session.provider.toLowerCase()} /> : <Icon name="check" size={16} />}
          <span className="today-item-copy"><strong>{title}</strong><small>
            {task?.completed ? "Done" : session ? projectName(session.cwd) : task ? "Task" : "Unavailable"}
          </small>{note && <small className="today-checkpoint-note">
            <span>{session ? "Saved next step" : "Checkpoint"} · </span>{note}
          </small>}</span>
          {canContinue && <button type="button" className={index === first ? "primary" : "secondary"}
            aria-label={`Continue ${title}`} disabled={!!pending} onClick={() => {
              if (task) onTask(task.id);
              else if (session?.terminalId) onSession(session);
              else if (session) void act(key(session), () => onResume(session), true);
            }}>Continue</button>}
          <button type="button" className="today-focus-up" aria-label={`Move ${title} up`} disabled={index === 0}
            onClick={() => {
              const next = [...focus];
              [next[index - 1], next[index]] = [item, next[index - 1]];
              onFocusChange(next);
            }}><Icon name="chevron" size={15} /></button>
          <button type="button" aria-label={`Remove ${title} from focus`}
            onClick={() => onFocusChange(focus.filter((_, at) => at !== index))}><Icon name="close" size={15} /></button>
        </li>;
      })}</ol>}
    </section>
    {caughtUp && <div className="today-caught-up">
      <Icon name="check" size={16} /><strong>You’re caught up</strong>
    </div>}
    <div className="today-columns">
      {!!(waiting.length || due.length) && <section aria-label="Needs you">
        <h3>Needs you</h3>
        <ul>{waiting.map((row) => <li key={key(row)}>
          <button type="button" className="today-item" onClick={() => onSession(row)}>
            <AgentIcon agent={row.provider.toLowerCase()} />
            <span className="today-item-copy"><strong>{row.title}</strong><small>{projectName(row.cwd)} · Waiting for input</small></span>
          </button>
        </li>)}
        {due.map(({ task, at }) => <li key={task.id}>
          <button type="button" className="today-item" onClick={() => onTask(task.id)}>
            <Icon name="check" size={16} />
            <span className="today-item-copy"><strong>{task.title}</strong><small>{task.folder ? projectName(task.folder) + " · " : ""}{at < +midnight ? "Overdue · " + dayText.format(at) : timeText.format(at)}</small></span>
          </button>
        </li>)}</ul>
      </section>}
      <div className="today-secondary">
        {!!reviews.length && <section aria-label="Ready to review">
          <h3>Ready to review</h3>
          <ul>{reviews.map(({ entry, row }) => <li key={entry.id}>
            <button type="button" className="today-item" onClick={() => onSession(row)}>
              <AgentIcon agent={row.provider.toLowerCase()} />
              <span className="today-item-copy"><strong>{row.title}</strong><small>{projectName(row.cwd)}</small></span>
            </button>
            <button type="button" className="secondary" disabled={!!pending}
              aria-label={`Mark ${row.title} reviewed`} onClick={() => void act(entry.id, () => onReview(entry.id))}>Mark reviewed</button>
          </li>)}</ul>
        </section>}
        {!!pickup.length && <section aria-label="Pick up work">
          <h3>Pick up work</h3>
          <ul>{pickup.map((row) => <li key={key(row)}>
            <button type="button" className="today-item" onClick={() => onSession(row)}>
              <AgentIcon agent={row.provider.toLowerCase()} />
              <span className="today-item-copy"><strong>{row.title}</strong><small>{projectName(row.cwd)} · {nextSteps[key(row)]?.next?.trim() || "Recently closed"}</small></span>
            </button>
            <button type="button" className="secondary" disabled={!connected || !!pending}
              aria-label={`Resume ${row.title}`} onClick={() => void act(key(row), () => onResume(row), true)}>Resume</button>
          </li>)}</ul>
        </section>}
        {!!recent.length && <section aria-label="Recently active">
          <h3>Recently active</h3>
          <ul>{recent.map((row) => <li key={key(row)}>
            <button type="button" className="today-item" onClick={() => onSession(row)}>
              <AgentIcon agent={row.provider.toLowerCase()} />
              <span className="today-item-copy"><strong>{row.title}</strong><small>{projectName(row.cwd)} · {row.terminalId ? "Live session" : "Saved conversation"}</small></span>
              <Icon name="arrow" size={15} />
            </button>
          </li>)}</ul>
        </section>}
      </div>
    </div>
    <footer className="today-preferences">
      <label><input type="checkbox" checked={openDaily} onChange={(event) => onOpenDaily(event.target.checked)} />
        Open Today on my first visit each day
      </label>
    </footer>
  </Overlay>;
}
