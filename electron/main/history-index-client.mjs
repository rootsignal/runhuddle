import { Worker } from "node:worker_threads";

export function historyIndexClient(database, onUpdated) {
  let worker;
  let disabled = false;
  let request;
  let nextID = 0;
  const calendarRequests = new Map();

  function finish(result, error) {
    if (!request) return;
    const { timer, resolve, reject } = request;
    request = undefined;
    clearTimeout(timer);
    if (error) reject(error);
    else resolve(result);
  }

  function disable(error) {
    disabled = true;
    const current = worker;
    worker = undefined;
    finish(undefined, error);
    for (const { timer, reject } of calendarRequests.values()) {
      clearTimeout(timer);
      reject(error ?? Error("History index closed"));
    }
    calendarRequests.clear();
    return current?.terminate();
  }

  function start() {
    if (disabled || worker) return worker;
    try {
      worker = new Worker(new URL("./history-index-worker.mjs", import.meta.url), {
        workerData: database,
      });
    } catch (error) {
      disable(error);
      return;
    }
    worker.on("message", (message) => {
      if (message.event === "updated") onUpdated();
      else if (calendarRequests.has(message.id)) {
        const { timer, resolve, reject } = calendarRequests.get(message.id);
        calendarRequests.delete(message.id);
        clearTimeout(timer);
        if (message.error) reject(Error(message.error));
        else resolve(message.result);
      } else if (message.id === request?.id)
        finish(message.result, message.error && Error(message.error));
    });
    worker.on("error", disable);
    worker.on("exit", () => disable(Error("History index stopped")));
    return worker;
  }

  return {
    sync(sessions, prune) {
      start()?.postMessage({ sessions, prune });
    },
    search(sessions, query, refresh, files) {
      const current = start();
      if (!current) return undefined;
      const id = ++nextID;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => disable(Error("History index timed out")), 12000);
        request = { id, timer, resolve, reject };
        current.postMessage({ id, sessions, query, refresh, files });
      });
    },
    calendar(sessions, boundaries) {
      const current = start();
      if (!current) return Promise.reject(Error("History index unavailable"));
      const id = ++nextID;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          calendarRequests.delete(id);
          reject(Error("Calendar activity timed out"));
        }, 12000);
        calendarRequests.set(id, { timer, resolve, reject });
        current.postMessage({ id, sessions, boundaries });
      });
    },
    cancel() {
      if (!request) return;
      worker?.postMessage({ cancel: true });
      finish({ results: [], incomplete: false });
    },
    close() {
      return disable();
    },
  };
}
