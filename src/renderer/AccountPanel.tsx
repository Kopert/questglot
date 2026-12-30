import { useState } from "react";
import type { AppState } from "../shared/state.ts";
import type { UsageWindow } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { clock } from "./messages.ts";

export function accountText({ account, folder }: AppState): string {
  switch (account?.state) {
    case "ready": return account.email ?? "Logged in";
    case "loggedOut": return "Not logged in";
    case "noClaude": return "Claude Code not found";
    case "unknown": return "Account unknown";
    case undefined: return folder.mode === "unset" ? "No account chosen" : "Checking…";
  }
}

const choose = (choice: "own" | "other" | "default"): void => { void bridge.command({ type: "choose-folder", choice }); };

function FolderChoices({ mode }: { mode: AppState["folder"]["mode"] }) {
  return (
    <div className="choices">
      <button className="choice" aria-pressed={mode === "own"} onClick={() => { choose("own"); }}>
        Separate folder (suggested)
        <small>A login only for this app. Other uses of Claude Code on this computer stay as they are.</small>
      </button>
      <button className="choice" aria-pressed={mode === "folder"} onClick={() => { choose("other"); }}>
        Another folder…
        <small>One you already use for a Claude login, or a new, empty one.</small>
      </button>
      <button className="choice" aria-pressed={mode === "default"} onClick={() => { choose("default"); }}>
        This computer's own account
        <small>The login that Claude Code normally uses here.</small>
      </button>
    </div>
  );
}

function windowText(part: UsageWindow | null | undefined): string {
  return part ? `${String(Math.round(part.usedFraction * 100))}%, resets ${clock(part.resetsAt)}` : "unknown";
}

function Login({ loggedIn }: { loggedIn: boolean }) {
  const [answer, setAnswer] = useState<{ opened: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button className={loggedIn ? "" : "primary"} onClick={() => { void bridge.login().then(setAnswer); }}>{loggedIn ? "Log in with another account" : "Log in"}</button>
      {answer?.opened ? <p className="quiet">Log in in the window that opened, then come back here.</p> : null}
      {answer && !answer.opened ? (
        <>
          <p>No terminal program was found. Run this command yourself, then come back here:</p>
          <code>{answer.text}</code>
          <button onClick={() => { void navigator.clipboard.writeText(answer.text).then(() => { setCopied(true); }); }}>{copied ? "Copied" : "Copy"}</button>
        </>
      ) : null}
    </>
  );
}

export function AccountPanel({ state, onClose }: { state: AppState; onClose: () => void }) {
  const { account, folder, usage, accountChanged } = state;
  if (folder.mode === "unset") {
    return (
      <section className="panel" aria-label="Claude account">
        <h2>Which Claude account should translate?</h2>
        <p>Nothing is sent to Claude before you choose. You can change this later.</p>
        <FolderChoices mode="unset" />
        <button onClick={onClose}>Close</button>
      </section>
    );
  }
  return (
    <section className="panel" aria-label="Claude account">
      <h2>Claude account</h2>
      {accountChanged ? (
        <div className="notice">
          <p>A different account is logged in than before. Translation waits until you confirm it.</p>
          <button onClick={() => { void bridge.command({ type: "confirm-account" }); }}>Use this account</button>
        </div>
      ) : null}
      <dl className="facts">
        <dt>Account</dt><dd>{accountText(state)}</dd>
        {account?.state === "ready" ? <><dt>Plan</dt><dd>{account.plan ?? "unknown"}</dd></> : null}
        <dt>Folder</dt><dd>{folder.path ?? "Claude Code's normal one"}</dd>
        <dt>5 hours</dt><dd>{windowText(usage?.fiveHour)}</dd>
        <dt>Week</dt><dd>{windowText(usage?.week)}</dd>
        {usage ? <><dt /><dd className="quiet">As of {clock(usage.receivedAt)}</dd></> : null}
      </dl>
      {account?.state === "noClaude" ? (
        <div className="notice">
          <p>Claude Code was not found on this computer.</p>
          <button onClick={() => { void bridge.command({ type: "open-install-page" }); }}>How to install it</button>
        </div>
      ) : <Login loggedIn={account?.state === "ready"} />}
      <div className="row">
        <button onClick={() => { void bridge.command({ type: "check-account" }); }}>Check again</button>
        {account?.state === "ready" ? <button onClick={() => { void bridge.command({ type: "refresh-usage" }); }}>Refresh usage</button> : null}
        <button onClick={onClose}>Close</button>
      </div>
      <h3>Change folder</h3>
      <FolderChoices mode={folder.mode} />
    </section>
  );
}
