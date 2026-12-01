import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { codexWorkingPrompt, screenshotReferences, sendDashboardFollowUp, stripDashboardNextSteps } from "../main/dashboard-follow-up.mjs";

const entry = { provider: "Codex", sessionID: "conversation-1" };
const terminalId = "terminal-1";
const terminal = { id: terminalId, agent: "codex", sessionID: entry.sessionID };
const idle = { ...entry, terminalId, state: "idle" };
function fixture(overrides = {}) {
  const replies = { list: [terminal], sessions: [idle], replay: { data: "\x1b[?2004h" }, ...overrides };
  const writes = [];
  return {
    writes,
    service: {
      async call(method, payload) {
        if (method === "write") writes.push(payload);
        return replies[method];
      },
    },
  };
}

test("dashboard follow-up writes one bracketed paste to the exact idle terminal", async () => {
  const { service, writes } = fixture();
  await sendDashboardFollowUp(service, entry, terminalId, "Check the mobile layout.", () => true);
  assert.deepEqual(writes, [{ id: terminalId, data: "\x1b[200~Check the mobile layout.\x1b[201~\r" }]);
});

test("dashboard preserves multiline follow-up text in one bracketed paste", async () => {
  const { service, writes } = fixture();
  const draft = "Checklist:\r\n" + "  - Review the update.\r\n".repeat(130) + "\tVerify it.";
  await sendDashboardFollowUp(service, entry, terminalId, draft, () => true);
  assert.equal(writes[0].data, "\x1b[200~" + draft.replace(/\r\n/g, "\n") + "\x1b[201~\r");
  await assert.rejects(sendDashboardFollowUp(service, entry, terminalId, "Line one\n\x1b[201~", () => true));
  assert.equal(writes.length, 1);
});

test("resumed Codex accepts dashboard follow-up only at a verified empty prompt", { skip: process.platform === "win32" }, async () => {
  const sessions = [{ ...idle, state: "disconnected" }];
  const prompt = "› Ask Codex to do anything\r\n← for agents · ? for shortcuts";
  const replay = { cols: 100, rows: 30, data: "\x1b[?2004h" + prompt };
  const ready = fixture({ sessions, replay });
  await sendDashboardFollowUp(ready.service, entry, terminalId, "Continue.", () => true);
  assert.equal(ready.writes.length, 1);
  for (const display of [
    "• Working (3s • esc to interrupt)\r\n" + prompt,
    "Would you like to run the following command?\r\nPermission required\r\n" + prompt,
    prompt.replace("Ask Codex to do anything", "unsent input"),
  ]) {
    const blocked = fixture({ sessions, replay: { ...replay, data: "\x1b[?2004h" + display } });
    await assert.rejects(sendDashboardFollowUp(blocked.service, entry, terminalId, "Continue.", () => true));
    assert.equal(blocked.writes.length, 0);
  }
});

test("long Unix Codex sessions can outlive the retained startup paste marker", { skip: process.platform === "win32" }, async () => {
  const history = "x".repeat(512 * 1024);
  const { service, writes } = fixture({ replay: { cols: 100, rows: 30, data: history } });
  await sendDashboardFollowUp(service, entry, terminalId, "Continue the review.", () => true);
  assert.deepEqual(writes, [{ id: terminalId, data: "\x1b[200~Continue the review.\x1b[201~\r" }]);

  const disabled = fixture({ replay: { cols: 100, rows: 30, data: (history + "\x1b[?2004l").slice(-history.length) } });
  await assert.rejects(sendDashboardFollowUp(disabled.service, entry, terminalId, "Continue.", () => true));
  assert.deepEqual(disabled.writes, []);
});

test("dashboard follow-up leaves changed, blocked, or unsupported terminal prompts untouched", async () => {
  for (const overrides of [
    { list: [{ ...terminal, sessionID: "other" }] },
    { sessions: [{ ...idle, state: "needsInput" }] },
    { sessions: [{ ...idle, state: "working" }] },
    { replay: { data: "\x1b[?2004h\x1b[?2004l" } },
  ]) {
    const { service, writes } = fixture(overrides);
    await assert.rejects(sendDashboardFollowUp(service, entry, terminalId, "Hello", () => true));
    assert.deepEqual(writes, []);
  }
  const { service, writes } = fixture();
  await assert.rejects(sendDashboardFollowUp(service, entry, terminalId, "Hello", () => false));
  await assert.rejects(sendDashboardFollowUp(service, entry, terminalId, "Hello\rSecond input", () => true));
  assert.deepEqual(writes, []);
});

test("dashboard follow-up saves screenshot references in the same explicit submit", async () => {
  const { service, writes } = fixture();
  const images = [Uint8Array.of(1).buffer, Uint8Array.of(2).buffer];
  await sendDashboardFollowUp(service, entry, terminalId, "Compare these.", () => true,
    images, (image) => Buffer.from(image), false, true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].id, terminalId);
  assert.ok(writes[0].data.startsWith("\x1b[200~Compare these.\n"));
  assert.ok(writes[0].data.endsWith("\x1b[201~\r"));
  const sent = writes[0].data.slice(6, -7);
  const references = sent.match(screenshotReferences)?.[0] ?? "";
  assert.match(sent, /Next step:.*Needs your decision:/);
  assert.equal(stripDashboardNextSteps(sent), "Compare these." + references);
  const files = Array.from(references.matchAll(/^- "(.+)"$/gm), ([, file]) => file);
  try {
    assert.equal(files.length, 2);
    assert.deepEqual(await Promise.all(files.map((file) => fs.readFile(file))), [Buffer.from([1]), Buffer.from([2])]);
  } finally {
    if (files.length) await fs.rm(path.dirname(files[0]), { recursive: true, force: true });
  }
});

test("a cleared Codex lock screen does not block dashboard follow-ups", async () => {
  const lock = "This conversation is open in another app.\r\nClose it there and press R to continue here.";
  const prompt = "› Ask Codex to do anything\r\n← for agents · ? for shortcuts";
  const replay = { cols: 100, rows: 30, data: "\x1b[?2004h" + lock };
  const blocked = fixture({ replay });
  await assert.rejects(sendDashboardFollowUp(blocked.service, entry, terminalId, "Continue.", () => true),
    /terminal is not accepting dashboard messages/);
  assert.deepEqual(blocked.writes, []);

  const ready = fixture({ replay: { ...replay, data: replay.data + "\x1b[2J\x1b[H" + prompt } });
  await sendDashboardFollowUp(ready.service, entry, terminalId, "Continue.", () => true);
  assert.deepEqual(ready.writes, [{ id: terminalId, data: "\x1b[200~Continue.\x1b[201~\r" }]);
});

test("a terminal reset invalidates a retained bracketed-paste marker", async () => {
  const { service, writes } = fixture({ replay: {
    cols: 100, rows: 30, data: "\x1b[?2004h\x1bc",
  } });
  await assert.rejects(sendDashboardFollowUp(service, entry, terminalId, "Continue.", () => true),
    /terminal is not accepting dashboard messages/);
  assert.deepEqual(writes, []);
});

test("queued follow-up requires an empty Codex prompt even when the session reports idle", { skip: process.platform === "win32" }, async () => {
  const prompt = "› Ask Codex to do anything\r\n← for agents · ? for shortcuts";
  const limit = 512 * 1024;
  const replay = { cols: 100, rows: 30, data: "" };
  const { service, writes } = fixture({ replay });
  const show = (screen) => { replay.data = ("x".repeat(limit) + "\x1b[2J\x1b[H" + screen).slice(-limit); };
  const send = () => sendDashboardFollowUp(service, entry, terminalId, "Continue.", () => true,
    [Uint8Array.of(1).buffer], (image) => Buffer.from(image), true);
  for (const screen of [
    "• Working (3s • esc to interrupt)\r\n" + prompt,
    prompt.replace("Ask Codex to do anything", "unsent input"),
    "\x1b[?2004l" + prompt,
    "\x1bc" + prompt,
  ]) {
    show(screen);
    assert.equal(await send(), "waiting");
    assert.deepEqual(writes, []);
  }
  show("1 background terminal running · /ps to view · /stop to close\r\n" + prompt);
  await send();
  assert.equal(writes.length, 1);
  const screenshot = writes[0].data.match(/^- "([^"]+)"\x1b\[201~\r$/m)?.[1];
  assert.ok(screenshot);
  try {
    assert.equal(writes[0].id, terminalId);
    assert.deepEqual(await fs.readFile(screenshot), Buffer.from([1]));
  } finally {
    await fs.rm(path.dirname(screenshot), { recursive: true, force: true });
  }
});

test("queued follow-up uses the live screen after the prompt text rolls out of replay", { skip: process.platform === "win32" }, async () => {
  const replay = { cols: 100, rows: 30, data: "3 background terminals running" };
  const { service, writes } = fixture({ replay });
  const send = () => sendDashboardFollowUp(service, entry, terminalId, "Continue.", () => true, [], undefined, true);
  assert.equal(await send(), "waiting");
  replay.screen = { bracketedPaste: true, lines: ["› unsent input", "? for shortcuts"] };
  assert.equal(await send(), "waiting");
  replay.screen.lines[0] = "› Ask Codex to do anything";
  await send();
  assert.deepEqual(writes, [{ id: terminalId, data: "\x1b[200~Continue.\x1b[201~\r" }]);
});

test("working Codex steering requires an empty composer and never falls back to a terminal write", { skip: process.platform === "win32" }, async () => {
  const prompt = "› Ask Codex to do anything";
  const screen = { bracketedPaste: true, cursorLine: prompt,
    lines: ["• Working (3s • esc to interrupt)", prompt, "← for agents · ? for shortcuts"] };
  assert.equal(codexWorkingPrompt(screen), true);
  assert.equal(codexWorkingPrompt({ ...screen, cursorLine: "› unsent draft" }), false);
  assert.equal(codexWorkingPrompt({ ...screen, lines: [prompt, "? for shortcuts"] }), false);
  assert.equal(codexWorkingPrompt({ ...screen, lines: [...screen.lines.slice(0, 2), "Permission required", "? for shortcuts"] }), false);

  const { service, writes } = fixture({ sessions: [{ ...idle, state: "working" }] });
  const call = service.call.bind(service);
  const steers = [];
  let ready = false;
  service.call = async (method, payload) => {
    if (method !== "steer-codex") return call(method, payload);
    steers.push(payload);
    return ready;
  };
  const send = () => sendDashboardFollowUp(service, entry, terminalId, "Use staging.", () => true, [], undefined, false, false, true);
  await assert.rejects(send(), /draft is ready to retry or queue/);
  ready = true;
  await send();
  assert.deepEqual(steers, Array.from({ length: 2 }, () => ({ id: terminalId, data: "\x1b[200~Use staging.\x1b[201~\r" })));
  assert.deepEqual(writes, []);
});
