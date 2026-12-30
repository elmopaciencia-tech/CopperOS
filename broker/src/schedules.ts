import { join } from "node:path";
import { DEFAULT_STORAGE_DIR, readJson, writeAtomic } from "./store/fs.js";
import { listWorkflows, type Workflow } from "./workflows.js";

const file = () => join(DEFAULT_STORAGE_DIR, "workflow-runs.json");

/** Pick one due mold. Persist the attempt before dispatch so a broker restart
 * never reruns the same occurrence. Missed intervals are coalesced. */
export function startSchedules(
  user: string,
  canRun: () => boolean,
  dispatch: (workflow: Workflow) => Promise<void>,
): void {
  let checking = false;
  setInterval(() => {
    if (checking || !canRun()) return;
    checking = true;
    void (async () => {
      const workflows = await listWorkflows(user);
      const recorded = (await readJson(file()) ?? {}) as Record<string, number>;
      const now = Date.now();
      const due = workflows
        .filter((workflow) => workflow.repeatMinutes)
        .map((workflow) => ({
          workflow,
          at: Math.max(Date.parse(workflow.updated), recorded[workflow.id] ?? 0) +
            workflow.repeatMinutes! * 60_000,
        }))
        .filter(({ at }) => at <= now)
        .sort((a, b) => a.at - b.at)[0];
      if (!due || !canRun()) return;
      const history = Object.fromEntries(workflows.flatMap(({ id }) =>
        recorded[id] ? [[id, recorded[id]]] : []));
      history[due.workflow.id] = now;
      await writeAtomic(file(), JSON.stringify(history));
      if (canRun()) await dispatch(due.workflow);
    })().catch((error) => console.error(`[schedule] ${error.message}`))
      .finally(() => { checking = false; });
  }, 30_000).unref();
}
