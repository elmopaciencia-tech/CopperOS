# DuckBrowse

DuckBrowse is a fork of CopperOS. The goal is a fast, reliable, model-agnostic browser agent for the user’s existing Chrome tabs. It should show where it acts, explain what it is waiting on, and let the user approve consequential actions. Local model CLIs and inexpensive hosted models are first-class options. The current local integration is Mistral Vibe.

## How it works

- **Chrome extension** (`extension/`). The Manifest V3 side panel shows tasks, approvals, live preview, and tool timings. `background.js` owns the WebSocket connection, per-chat tab state, and browser operation routing. `cdp.js`, `snapshot.js`, and `input.js` handle Chrome DevTools Protocol, the accessibility tree, and input. `presence.js`, `overlay.js`, and `workspace.js` show the cursor and manage task tabs.
- **Local broker** (`broker/`). `src/index.ts` starts the broker. `src/agent.ts` manages turns, batches, approval pauses, and replanning. `src/tools.ts` defines browser tools. `src/vibe.ts` invokes the signed-in Vibe CLI with its own tools disabled and translates its structured response into broker tool calls. The broker validates and executes those calls through the extension.
- **Repeatable work**. `extension/workflow-recorder.js` turns a demonstration into editable steps. `broker/src/workflows.ts` and `broker/src/schedules.ts` save and schedule them. Browser diagnostics and GIF export live in the extension.
- **Compatibility**. The extension is branded DuckBrowse. The GitHub fork, hosted CopperOS service, and existing `COPPEROS_*` configuration names retain their upstream names. Keep compatibility with existing chat data and the WebSocket protocol unless a change includes a migration.

## Develop and verify

From the repository root, run:

```sh
npm --prefix broker ci
npm --prefix broker run typecheck
node --check extension/sidepanel.js
```

For local Vibe use, set `COPPEROS_LOCAL_MODEL=vibe` in `broker/.env`. The default model alias is `mistral-5-0-flash`, and the default thinking level is `max`. Set `COPPEROS_VIBE_ROUTINE_THINKING=low` to enable lighter routine calls with recovery at the configured higher effort. The adapter currently reads accessibility snapshots and page text. Live preview and GIF recording are separate from model perception.

Start the broker from `broker/` with `npm start` so it reads the local `.env`. The extension connects to `127.0.0.1:7331`. Load or reload `extension/` from `chrome://extensions` in **Google Chrome Beta**, and select **Switch to this computer** if prompted. Use the `agent-browser` CLI and skill for browser automation. Only one extension instance should connect to a broker. Give parallel browser tests a separate Chrome profile, broker port, and `STORAGE_DIR`, and point the test extension at that broker.

For an end-to-end check, use a disposable local page with a form, a navigation, and a verifiable result. Check that a model can batch known actions, pause for approval, recover from a failed action or changed page, and report evidence from the browser. Test the real Chrome side panel as well as the broker. Keep `broker/.env`, Chrome profiles, and `storage/` out of commits and shared artifacts.

## Improvement priorities

1. **Measure before optimizing.** Compare the same workflow with the same browser fixture and record completion, model rounds, tool calls, tokens, model time, browser time, and approval wait. Make one change at a time and rerun it. A previous Chrome Beta form-and-diagnostics check went from eight rounds to four. On the updated run, Vibe took about 26 seconds and browser actions about 3 seconds.
2. **Teach models to batch known work.** Execute actions in order when their targets and inputs are already known. Replan after a failure, approval pause, or a page change that invalidates queued targets. Keep approval checks in the broker. Prevent repeated observations and navigation cycles from consuming the run.
3. **Improve how users follow a task.** Keep the side panel readable at Chrome’s narrow width. Give waiting, executing, approval, and completion states distinct meanings. Show the cursor, what ran, what failed, and where time went.
4. **Keep provider integration replaceable.** Measure Vibe startup and repeated context costs before changing the process model. Make additional CLI or API adapters share the same validation, approvals, and browser tools. Evaluate inexpensive models on task success as well as speed.

The standard smoke checks cover real form interaction, browser diagnostics, workflow recording and scheduled approval, and GIF export. Add a focused regression check when a change affects one of these paths.
