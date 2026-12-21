import type { FocusAction } from "./Today";
import { useState } from "react";
import { Icon } from "./Icons";
import { Overlay } from "./KeyboardTools";
import type { HistoryAnchor, Session } from "./types";

export type Task = {
  id: string;
  title: string;
  description?: string;
  checkpoint?: string;
  folder?: string;
  session?: string;
  replyAnchor?: HistoryAnchor;
  remindAt?: string;
  notifiedAt?: number;
  completed?: boolean;
};

const sessionKey = (row: Session) => row.provider + ":" + row.sessionID;
const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).at(-1) || folder;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function Tasks({ tasks, projects, sessions, capture, selectedTask, returnToCalendar, focusAction, onSave, onOpenSession, onClose }: {
  tasks: Task[];
  projects: string[];
  sessions: Session[];
  capture: boolean;
  selectedTask?: Task;
  returnToCalendar?: boolean;
  focusAction: FocusAction;
  onSave: (task: Task) => void;
  onOpenSession: (row: Session, anchor?: HistoryAnchor) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Task | undefined>(() => capture ? { id: crypto.randomUUID(), title: "", ...selectedTask } : selectedTask);
  const [showCompleted, setShowCompleted] = useState(false);
  const [error, setError] = useState("");
  const [calendarStatus, setCalendarStatus] = useState("");
  const [exporting, setExporting] = useState(false);
  async function exportCalendar(task: Task, at: number) {
    setExporting(true);
    setError("");
    setCalendarStatus("");
    try {
      if (await window.runhuddle.exportTaskCalendar({ id: task.id, title: task.title, at }))
        setCalendarStatus("Calendar file saved. Open the .ics file to import the reminder.");
    } catch {
      setError("Couldn’t save the calendar file. Try again.");
    } finally {
      setExporting(false);
    }
  }
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  const groups = ["Overdue", "Today", "Upcoming", "Inbox", "Completed"];
  const due = (task: Task) => task.remindAt ? new Date(task.remindAt).getTime() : Infinity;
  const groupFor = (task: Task) => task.completed ? "Completed" : !task.remindAt ? "Inbox"
    : due(task) < Date.now() ? "Overdue" : due(task) < +tomorrow ? "Today" : "Upcoming";
  const availableSessions = sessions.filter((row) => !editing?.folder || row.cwd === editing.folder);
  function save(task: Task) {
    try {
      onSave(task);
      setError("");
      return true;
    } catch {
      setError("Couldn’t save your tasks. Try again.");
      return false;
    }
  }
  const heading = capture ? "New task" : returnToCalendar ? "Edit task" : "Tasks";
  return <Overlay label={heading} className="runhuddle-tasks" onClose={onClose}>
    <header>
      <h2><Icon name="check" size={19} />{heading}</h2>
      {returnToCalendar ? <button type="button" className="dashboard-preview-back" onClick={onClose}>
        <Icon name="arrow" size={15} /> Back to calendar
      </button> : <button type="button" aria-label={capture ? "Close new task" : "Close tasks"} onClick={onClose}>
        <Icon name="close" size={18} />
      </button>}
    </header>
    {editing ? <form onSubmit={(event) => {
      event.preventDefault();
      const title = editing.title.trim();
      if (title && save({ ...editing, title, description: editing.description?.trim() || undefined })) {
        if (capture || returnToCalendar) onClose();
        else setEditing(undefined);
      }
    }}>
      <label>Subject<input autoFocus data-overlay-focus required maxLength={240} value={editing.title} placeholder="What do you need to remember?"
        onChange={(event) => setEditing({ ...editing, title: event.target.value })} /></label>
      <label><span>Details <small>(optional)</small></span>
        <textarea rows={4} value={editing.description ?? ""} placeholder="Add notes or paste instructions"
          onChange={(event) => setEditing({ ...editing, description: event.target.value })} />
      </label>
      <label><span>Reminder date and time <small>(optional)</small></span>
        <input type="datetime-local" value={editing.remindAt ?? ""}
          onChange={(event) => setEditing({ ...editing, remindAt: event.target.value || undefined })} />
      </label>
      <small>RunHuddle sends reminders while it’s open. Missed reminders appear when you reopen it.</small>
      <details open={editing.folder || editing.session ? true : undefined}>
        <summary>Link a project or session</summary>
        {editing.replyAnchor && <small>Linked to the original reply.</small>}
        <label>Project<select value={editing.folder ?? ""} onChange={(event) =>
          setEditing({ ...editing, folder: event.target.value || undefined, session: undefined, replyAnchor: undefined })}>
          <option value="">No project</option>
          {editing.folder && !projects.includes(editing.folder) && <option value={editing.folder}>{folderName(editing.folder)}</option>}
          {projects.map((folder) => <option value={folder} key={folder}>{folderName(folder)}</option>)}
        </select></label>
        <label>Session<select value={editing.session ?? ""} onChange={(event) => {
          const row = sessions.find((item) => sessionKey(item) === event.target.value);
          setEditing({ ...editing, session: row && sessionKey(row), folder: row?.cwd || editing.folder, replyAnchor: undefined });
        }}>
          <option value="">No session</option>
          {editing.session && !availableSessions.some((row) => sessionKey(row) === editing.session) &&
            <option value={editing.session}>Unavailable session</option>}
          {availableSessions.map((row) => <option value={sessionKey(row)} key={sessionKey(row)}>
            {row.title} · {folderName(row.cwd)}
          </option>)}
        </select></label>
      </details>
      <footer><button type="button" onClick={capture || returnToCalendar ? onClose : () => setEditing(undefined)}>Cancel</button>
        <button className="primary" disabled={!editing.title.trim()}>Save task</button></footer>
    </form> : <>
      <div className="task-toolbar">
        <button className="primary" autoFocus data-overlay-focus onClick={() => setEditing({ id: crypto.randomUUID(), title: "" })}><Icon name="plus" size={15} /> New task</button>
        {tasks.some((task) => task.completed) && <label><input type="checkbox" checked={showCompleted}
          onChange={(event) => setShowCompleted(event.target.checked)} /> Show completed</label>}
      </div>
      {calendarStatus && <p role="status">{calendarStatus}</p>}
      <div className="task-list">
        {!tasks.some((task) => !task.completed || showCompleted) && <p>No open tasks.</p>}
        {groups.filter((group) => group !== "Completed" || showCompleted).map((group) => {
          const rows = tasks.filter((task) => groupFor(task) === group).sort((a, b) => due(a) - due(b));
          if (!rows.length) return null;
          return <section key={group} aria-label={group}><h3>{group}</h3>
            <ul>{rows.map((task) => {
              const focus = focusAction({ kind: "task", id: task.id });
              const source = sessions.find((row) => sessionKey(row) === task.session);
              return <li key={task.id}>
                <input type="checkbox" aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                  checked={!!task.completed} onChange={(event) => save({ ...task, completed: event.target.checked })} />
                <div>
                  <strong>{task.title}</strong>
                  {task.description && <p className="task-description">{task.description}</p>}
                  <small>{[task.remindAt && dateFormat.format(due(task)), task.folder && folderName(task.folder)].filter(Boolean).join(" · ")}</small>
                  <div className="task-links">
                    {!task.completed && <button type="button" className="task-source" disabled={focus.disabled}
                      aria-label={`${focus.label} · ${task.title}`} onClick={focus.toggle}><Icon name="sun" size={14} /> {focus.label}</button>}
                    {source && <button type="button" className="task-source" onClick={() => onOpenSession(source, task.replyAnchor)}>{task.replyAnchor ? "Open original reply" : `Open ${source.title}`}</button>}
                    {Number.isFinite(due(task)) && <button type="button" className="task-source" disabled={exporting}
                      title="Save a calendar file with the subject and reminder time"
                      aria-label={`Add ${task.title} to calendar`}
                      onClick={() => void exportCalendar(task, due(task))}><Icon name="calendar" size={14} /> Add to calendar</button>}
                  </div>
                </div>
                <button type="button" aria-label={`Edit ${task.title}`} onClick={() => setEditing(task)}><Icon name="pencil" size={15} /></button>
              </li>;
            })}</ul>
          </section>;
        })}
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </Overlay>;
}
