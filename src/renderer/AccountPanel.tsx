import { useState } from "react";
import type { AppState } from "../shared/state.ts";
import type { UsageWindow } from "../shared/types.ts";
import { bridge } from "./bridge.ts";
import { clock } from "./messages.ts";
import { setTranslator } from "./TranslatorSettings.tsx";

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
  // This component goes away once the login is done, and the message with it.
  const [answer, setAnswer] = useState<{ opened: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button className={loggedIn ? "" : "primary"} onClick={() => { void bridge.login().then(setAnswer); }}>{loggedIn ? "Log in with another account" : "Log in"}</button>
      {answer?.opened ? <p className="quiet">Waiting for the login. Finish it in the window that opened, then come back here.</p> : null}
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

/** The very first question. Nothing is sent anywhere before the choices that follow it. */
function TranslatorChoices({ onClaude, onClose }: { onClaude: () => void; onClose: () => void }) {
  return (
    <section className="panel" aria-label="Translator">
      <h2>What should translate?</h2>
      <p>Nothing is sent before you have set this up. You can change it later.</p>
      <div className="choices">
        <button className="choice" onClick={onClaude}>
          Claude Code
          <small>Uses the limits of a Claude account that you choose next.</small>
        </button>
        <button className="choice" onClick={() => { setTranslator("endpoint"); }}>
          An endpoint
          <small>Another model, on this computer or at a service, through an OpenAI-compatible address.</small>
        </button>
      </div>
      <button onClick={onClose}>Close</button>
    </section>
  );
}

export function AccountPanel({ state, firstStart, onClose }: { state: AppState; firstStart: boolean; onClose: () => void }) {
  const { account, folder, usage, accountChanged } = state;
  const [changing, setChanging] = useState(false);
  // Another folder or account means the change is done.
  const login = `${folder.mode} ${folder.path ?? ""} ${account?.state === "ready" ? (account.email ?? "") : ""}`;
  const [shownLogin, setShownLogin] = useState(login);
  if (login !== shownLogin) {
    setShownLogin(login);
    setChanging(false);
  }
  const [claudeChosen, setClaudeChosen] = useState(!firstStart);
  const loggedIn = account?.state === "ready";
  if (folder.mode === "unset" && !claudeChosen) return <TranslatorChoices onClaude={() => { setClaudeChosen(true); }} onClose={onClose} />;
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
  if (firstStart && loggedIn && !accountChanged) {
    return (
      <section className="panel" aria-label="Claude account">
        <h2>You're logged in</h2>
        <dl className="facts">
          <dt>Account</dt><dd>{accountText(state)}</dd>
          <dt>Plan</dt><dd>{account.plan ?? "unknown"}</dd>
        </dl>
        <p className="quiet">Click the account at the bottom of the main window to see your usage or to change it.</p>
        <button className="primary" onClick={onClose}>Continue</button>
      </section>
    );
  }
  return (
    <section className="panel" aria-label="Claude account">
      <div className="title">
        <h2>{firstStart ? "Log in to Claude" : "Claude account"}</h2>
        <button onClick={onClose}>Close</button>
      </div>
      {accountChanged ? (
        <div className="notice">
          <p>A different account is logged in than before. Translation waits until you confirm it.</p>
          <button onClick={() => { void bridge.command({ type: "confirm-account" }); }}>Use this account</button>
        </div>
      ) : null}
      <dl className="facts">
        <dt>Account</dt><dd>{accountText(state)}</dd>
        {loggedIn ? <><dt>Plan</dt><dd>{account.plan ?? "unknown"}</dd></> : null}
        <dt>Folder</dt><dd>{folder.path ?? "Claude Code's normal one"}</dd>
        {loggedIn ? <><dt>5 hours</dt><dd>{windowText(usage?.fiveHour)}</dd><dt>Week</dt><dd>{windowText(usage?.week)}</dd></> : null}
        {usage ? <><dt /><dd className="quiet">As of {clock(usage.receivedAt)}</dd></> : null}
      </dl>
      {account?.state === "noClaude" ? (
        <div className="notice">
          <p>Claude Code was not found on this computer.</p>
          <button onClick={() => { void bridge.command({ type: "open-install-page" }); }}>How to install it</button>
        </div>
      ) : loggedIn || !account ? null : <Login loggedIn={false} />}
      <div className="row">
        <button onClick={() => { void bridge.command({ type: "check-account" }); }}>Check again</button>
        {loggedIn ? <button onClick={() => { void bridge.command({ type: "refresh-usage" }); }}>Refresh usage</button> : null}
        <button aria-expanded={changing} onClick={() => { setChanging(!changing); }}>Change account…</button>
      </div>
      {changing ? (
        <>
          {loggedIn ? <Login loggedIn /> : null}
          <h3>Where the login is kept</h3>
          <FolderChoices mode={folder.mode} />
        </>
      ) : null}
    </section>
  );
}
