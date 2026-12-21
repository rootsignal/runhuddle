import { useLayoutEffect, useRef, useState } from "react";

const steps = [
  { id: "dashboard-projects", title: "Your projects, already here",
    text: "RunHuddle finds projects in the agent history stored on this Mac. With no live sessions, the start page suggests a recent conversation to preview or lets you start new work. Choose Resume from the preview when you’re ready. Browse all history opens your archive; Projects narrows your workspace." },
  { id: "dashboard-today", title: "Start your day with Today",
    text: "Today brings together work ready for review, recent activity, and sessions to pick up. Enable Open Today on my first visit each day inside Today if you want it to be your daily starting point." },
  { id: "dashboard-today", title: "Choose your focus",
    text: "Inside Today, use Add to focus to choose up to three tasks or sessions. Reorder them as priorities change. Use Wrap up to save a checkpoint for unfinished work so you know where to resume." },
  { id: "dashboard-tasks", title: "Keep track of to-dos",
    text: "Open Tasks and choose New task. Add details, an optional reminder, and a link to a project or session. To capture text from Preview or Agent terminal, select it and right-click to create a task. Agent terminal also has a Create task button for selected text. If the agent captures the mouse, hold Option on macOS or Shift on Windows and Linux while dragging. Mark tasks done as you finish, or add them to your focus. Reminders arrive while RunHuddle is open; missed ones appear when you reopen it." },
  { id: "dashboard-calendar", title: "Plan and revisit your week",
    text: "Calendar shows scheduled tasks and session activity in Month or Week view. Select a day to review its agenda, create a task, or reschedule a reminder." },
  { id: "dashboard-launch", title: "Start a session",
    text: "Choose New session, pick a project folder, then choose an AI agent. Install and sign in to your agent CLI separately. Use Recent to pick up an existing conversation." },
  { id: "dashboard-review", title: "Review an update",
    text: "Select a live session and open Preview. Read Your instruction, then Agent update. Next review jumps to completed work, and Next attention jumps to sessions waiting for input." },
  { id: "dashboard-layout", title: "Make Preview yours",
    text: "In a live session’s Preview, open Preview layout beside the view buttons. Show or hide Recent turns, Uncommitted, Turn changes, and File and link references. Your choices are remembered." },
  { id: "dashboard-turns", title: "Move between turns",
    text: "Once a session has several turns, use the previous and next arrows in Preview to read earlier instructions and replies. Enable Recent turns in Preview layout for a selectable timeline; the arrows remain available when the shell is open." },
  { id: "dashboard-views", title: "Inspect files and changes",
    text: "File and link references opens files and pages mentioned in a reply. Turn changes shows captured changes for a turn when available. Uncommitted and the Changes view let you review the current checkout. Agent terminal opens the live CLI." },
  { id: "dashboard-follow-up", title: "Send a follow-up",
    text: "Write a follow-up in Preview and press Enter to send. Use Shift+Enter for a new line. When Queue follow-up is available, you can line up a message while the agent works. Use Send now when available to steer the current turn." },
  { id: "dashboard-palette", title: "Find your next tool",
    text: "Use the Files filter in conversation search to find documents mentioned in agent replies. Open Command Palette to find actions, Quick Terminal, and keyboard shortcuts. A live session also has Browser and Dashboard shell controls. Replay this tour anytime from Help → Getting started." },
] as const;

function placeCallout(target: DOMRect, card: DOMRect, width: number, height: number) {
  const gap = 16;
  const inset = 12;
  const centeredX = target.left + (target.width - card.width) / 2;
  const centeredY = target.top + (target.height - card.height) / 2;
  const clamp = (value: number, max: number) => Math.max(inset, Math.min(value, max - inset));

  if (target.right + gap + card.width <= width - inset)
    return { left: target.right + gap, top: clamp(centeredY, height - card.height) };
  if (target.left - gap - card.width >= inset)
    return { left: target.left - gap - card.width, top: clamp(centeredY, height - card.height) };

  const below = target.bottom + gap;
  const above = target.top - gap - card.height;
  return {
    left: clamp(centeredX, width - card.width),
    top: below + card.height <= height - inset ? below : Math.max(inset, above),
  };
}

export function GettingStarted({ onClose }: {
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLElement>(null);
  const highlight = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const step = steps[index];

  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useLayoutEffect(() => {
    const element = dialog.current!;
    const tip = card.current!;
    const ring = highlight.current!;
    const app = element.parentElement!;
    const find = (id: string) => [...app.querySelectorAll<HTMLElement>(`[data-tour-anchor="${id}"]`)]
      .find((anchor) => anchor.getClientRects().length > 0);
    const target = find(step.id);

    function update() {
      const bounds = target?.getBoundingClientRect();
      ring.hidden = !bounds;
      element.toggleAttribute("data-anchored", Boolean(bounds));
      if (bounds) element.dataset.highlight = step.id;
      else delete element.dataset.highlight;
      if (!bounds) {
        tip.style.removeProperty("left");
        tip.style.removeProperty("top");
        return;
      }
      const { left, top } = placeCallout(bounds, tip.getBoundingClientRect(), element.clientWidth, element.clientHeight);
      Object.assign(tip.style, { left: left + "px", top: top + "px" });
      Object.assign(ring.style, {
        left: bounds.left - 4 + "px",
        top: bounds.top - 4 + "px",
        width: bounds.width + 8 + "px",
        height: bounds.height + 8 + "px",
      });
    }

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observer.observe(tip);
    if (target) observer.observe(target);
    return () => observer.disconnect();
  }, [step]);

  const finished = index === steps.length - 1;
  return (
    <dialog ref={dialog} className="getting-started" aria-label="Getting started"
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
      <div ref={highlight} className="tour-highlight" aria-hidden="true" hidden />
      <section ref={card} className="tour-card" aria-labelledby="tour-title">
        <div aria-live="polite">
          <small>Getting started · {index + 1} of {steps.length}</small>
          <h2 id="tour-title">{step.title}</h2>
          <p>{step.text}</p>
        </div>
        <footer>
          <button onClick={onClose}>Skip guide</button>
          <div>
            {index > 0 && <button onClick={() => setIndex(index - 1)}>Back</button>}
            <button autoFocus className="primary" onClick={finished ? onClose : () => setIndex(index + 1)}>
              {finished ? "Done" : "Next"}
            </button>
          </div>
        </footer>
      </section>
    </dialog>
  );
}
