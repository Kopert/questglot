#!/usr/bin/env node
// Stand-in for Claude Code: same messages, no account. FAKE_CLAUDE picks the behaviour, FAKE_CLAUDE_LOG records what arrived.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
// A file lets a test change the behaviour of a running app.
const mode = () => (existsSync(process.env.FAKE_CLAUDE ?? "") ? readFileSync(process.env.FAKE_CLAUDE, "utf8").trim() : process.env.FAKE_CLAUDE ?? "ok");
const note = (entry) => { if (process.env.FAKE_CLAUDE_LOG) appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify({ pid: process.pid, ...entry })}\n`); };
const send = (message) => { process.stdout.write(`${JSON.stringify(message)}\n`); };
const finish = (result, extra = {}) => { send({ type: "result", subtype: "success", is_error: false, result, ...extra }); };
const fail = (error, text) => {
  send({ type: "assistant", message: { model: "<synthetic>", content: [{ type: "text", text }] }, error });
  finish(text, { is_error: true });
};
const usage = (status, five, week) => {
  send({ type: "rate_limit_event", rate_limit_info: { status, resetsAt: 1772629800, unifiedWindows: {
    five_hour: { utilization: five, resetsAt: 1772629800 }, seven_day: { utilization: week, resetsAt: 1772956800 } } } });
};

note({ args, cwd: process.cwd(), env: Object.keys(process.env), configDir: process.env.CLAUDE_CONFIG_DIR ?? null });

if (args[0] === "auth") {
  if (mode() === "status-text") { console.log("Logged in, probably"); process.exit(0); }
  if (mode() === "status-bare") { send({ loggedIn: true }); process.exit(0); }
  const loggedOut = mode() === "auth";
  send(loggedOut ? { loggedIn: false } : { loggedIn: true, authMethod: "claude.ai", email: "name@example.com", subscriptionType: "pro" });
  process.exitCode = loggedOut ? 1 : 0;
} else {
  let translated = 0;
  createInterface({ input: process.stdin }).on("line", (line) => {
    const { content } = JSON.parse(line).message;
    note({ content: typeof content === "string" ? content : content.map((block) => (block.type === "text" ? JSON.parse(block.text) : block)) });
    if (content === "/clear") {
      if (mode() === "clear-fails") finish("no", { is_error: true });
      else finish("");
      return;
    }
    if (content === "/usage") {
      finish(mode() === "odd-usage" ? "All good!" : "You are currently using your subscription\n\nCurrent session: 21% used · 1h 10m of 5h · resets Mar 4, 2:10pm (Europe/Paris)\nCurrent week (all models): 43% used · day 3 of 7 · resets Mar 8, 9am (Europe/Paris)\n");
      return;
    }
    const answer = JSON.stringify({ kind: "dialogue", blocks: [{ source: "村長「娘が…」", translation: `Chief: "My daughter…" ${++translated}`, speaker: "Chief", box: [10, 10, 200, 60] }],
      previousCorrection: null, factChanges: [], note: null });
    switch (mode()) {
      case "malformed": finish("Sorry, I can't read this."); break;
      case "limit": usage("rejected", 1, 0.8); fail("rate_limit", "You've hit your limit"); break;
      case "auth": fail("authentication_failed", "Not logged in · Please run /login"); break;
      case "error": fail("server_error", "Something broke"); break;
      case "hang": break;
      case "crash": process.stderr.write("boom\n"); process.exit(3); break;
      case "no-usage": finish(answer); break;
      case "odd-usage": send({ type: "rate_limit_event", rate_limit_info: "?" }); finish(answer); break;
      case "no-text": finish(JSON.stringify({ kind: "other", blocks: [], previousCorrection: null, factChanges: [], note: null })); break;
      case "html": finish(answer.replace("Chief: ", "<b>x</b> ")); break;
      case "corrects": finish(JSON.stringify({ ...JSON.parse(answer), previousCorrection: "The corrected line" })); break;
      case "slow": setTimeout(() => { finish(answer); }, 700); break;
      default: usage("allowed_warning", 0.21, 0.43); finish(answer);
    }
  });
}
