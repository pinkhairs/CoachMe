import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { apiFetch } from "./api";
import { dateKey, type State, type Plan, coachKey, coachListKey, sharedMemoryKey } from "./storage";

type AccountInfo = { enabled: boolean; registration: boolean; user: string | null };
type Workspace = {
  version: number;
  memory: string[];
  coaches: { id: string; state: unknown }[];
  selected: string | null;
};

export type CoachStorage = Pick<Storage, "getItem" | "setItem"> & { requireAccount?: (plan: Plan) => void; resumeSetup?: boolean };

async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await apiFetch(url, method, body);
  if (response.status === 204) return undefined as T;
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw Error(payload?.error ?? "Could not reach the account service.");
  }
  return response.json();
}

class AccountStorage implements CoachStorage {
  private values = new Map<string, string>();
  private version: number;
  private revision = 0;
  private saved = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private saving?: Promise<void>;

  constructor(workspace: Workspace, private status: (status: string, failed?: boolean) => void) {
    this.version = workspace.version;
    if (workspace.selected) this.values.set(coachListKey, JSON.stringify({
      ids: workspace.coaches.map(coach => coach.id), selected: workspace.selected,
    }));
    for (const coach of workspace.coaches) this.values.set(coachKey(coach.id), JSON.stringify(coach.state));
    this.values.set(sharedMemoryKey, JSON.stringify(workspace.memory));
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
    this.revision++;
    this.status("Saving changes…");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush().catch(() => undefined); }, 450);
  }

  snapshot(): Workspace {
    const index: { ids: string[]; selected: string | null } = JSON.parse(
      this.getItem(coachListKey) ?? '{"ids":["first"],"selected":"first"}',
    );
    return {
      version: this.version,
      selected: index.selected,
      memory: JSON.parse(this.getItem(sharedMemoryKey) ?? "[]"),
      coaches: index.ids.map(id => ({ id, state: JSON.parse(this.getItem(coachKey(id)) ?? "{}") })),
    };
  }

  flush() {
    if (this.timer) clearTimeout(this.timer);
    if (this.saving) return this.saving;
    this.saving = this.save().finally(() => { this.saving = undefined; });
    return this.saving;
  }

  private async save() {
    try {
      while (this.revision !== this.saved) {
        const revision = this.revision;
        const result = await request<{ version: number }>("/api/workspace", "PUT", this.snapshot());
        this.version = result.version;
        this.saved = revision;
      }
      this.status("Saved to your account");
    } catch (error) {
      this.status(error instanceof Error ? error.message : "Could not save changes.", true);
      throw error;
    }
  }
}

export function AccountGate({ children }: { children: (storage: CoachStorage, mode: string) => ReactNode }) {
  const [info, setInfo] = useState<AccountInfo>();
  const [storage, setStorage] = useState<AccountStorage>();
  const [status, setStatus] = useState({ text: "", failed: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(true);
  const [attempt, retry] = useState(0);
  const requestInProgress = useRef(false);

  const [auth, showAuth] = useState(false);
  const [setupPlan, setSetupPlan] = useState<Plan>();
  const [guest] = useState(() => {
    const values = new Map<string,string>();
    return {
      getItem: (key:string) => values.get(key) ?? null,
      setItem: (key:string,value:string) => { values.set(key,value); },
      requireAccount: (plan: Plan) => { setSetupPlan(plan); showAuth(true); },
      reset: () => values.clear(),
    };
  });

  function createStorage(workspace: Workspace) {
    return new AccountStorage(workspace, (text, failed = false) => setStatus({ text, failed }));
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const account = await request<AccountInfo>("/api/account");
        const workspace = account.user ? await request<Workspace>("/api/workspace") : undefined;
        if (cancelled) return;
        setInfo(account);
        setStorage(workspace && createStorage(workspace));
      } catch (error) {
        if (!cancelled) setError(error instanceof Error ? error.message : "Could not connect to the account service.");
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [attempt]);

  useEffect(() => {
    if (!storage) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (!status.failed && status.text !== "Saving changes…") return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [storage, status]);

  async function run(action: () => Promise<void>) {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Please retry."); }
    finally { setBusy(false); requestInProgress.current = false; }
  }

  async function signIn(form: HTMLFormElement, register: boolean) {
    const fields = new FormData(form);
    const { user } = await request<{ user: string }>(
      register ? "/api/account/register" : "/api/account/login",
      "POST",
      { username: fields.get("username"), password: fields.get("password") },
    );
    const workspace = await request<Workspace>("/api/workspace");
    const account: AccountStorage & CoachStorage = createStorage(workspace);
    const draft = guest.getItem(coachKey("first"));
    if (draft && !workspace.coaches.length) {
      const state: State = JSON.parse(draft);
      if (setupPlan) {
        const created = dateKey(new Date());
        state.approved = true;
        state.created = created;
        state.commitments = [{ from: created, days: state.days }];
        state.plan = { ...setupPlan, forecast: "", forecastApproach: undefined, milestones: undefined, stretchOptions: undefined };
      }
      account.setItem(coachKey("first"), JSON.stringify(state));
      account.resumeSetup = true;
    }
    guest.reset();
    setSetupPlan(undefined);
    showAuth(false);
    setStorage(account);
    setInfo({ ...info!, user });
  }

  function clear() {
    setStorage(undefined);
    setConfirmDelete(false);
    setStatus({ text: "", failed: false });
    setInfo({ ...info!, user: null });
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(storage!.snapshot(), null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "coachme-data.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (offline || info?.enabled === false) return children(localStorage, "Local preview");
  if (checking) return <main><p role="status">Checking your account…</p></main>;
  if (!info) return <main>
    <h1>CoachMe</h1><p role="alert">{error}</p>
    <button onClick={() => { setChecking(true); setError(""); retry(attempt + 1); }}>Try again</button>
    <button className="soft" onClick={() => setOffline(true)}>Open local workspace</button>
  </main>;

  const setupDraft = guest.getItem(coachKey("first"));
  const setupState: State | null = setupDraft ? JSON.parse(setupDraft) : null;

  if (!storage) return <>
    <div hidden={auth}>
      <aside className="account-bar"><button className="soft" onClick={()=>showAuth(true)}>Sign in</button></aside>
      {children(guest, "")}
    </div>
    {auth && <main>
    <button disabled={busy} className="soft" onClick={()=>{ setSetupPlan(undefined); showAuth(false); }}>← Back to setup</button>
    <h1>{setupPlan ? "Get started" : "Sign in to CoachMe"}</h1>
    {setupPlan && <div className="forecast-result forecast-hero">
      <strong>{setupState?.goal}</strong>
      <p>{setupPlan.forecastApproach && <><b>{setupPlan.forecastApproach}</b><br /></>}{setupPlan.forecast}</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const register = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "register";
      void run(() => signIn(form, register));
    }}>
      <fieldset disabled={busy}>
        <label>Username<input name="username" autoComplete="username" minLength={3} maxLength={32} required/></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" minLength={12} maxLength={128} required/></label>
        <button type="submit">Sign in</button>
        {info.registration && <button type="submit" value="register" className="soft">Create account</button>}
      </fieldset>
    </form>
  </main>}</>;

  return <>
    <aside className="account-bar signed-in-account">
      <button className="soft account-toggle" aria-expanded={accountOpen}
        onClick={() => setAccountOpen(!accountOpen)}>Account</button>
      <div className="account-actions" data-open={accountOpen}>
      <small>{info.user} · {status.text || "Account workspace"}</small>
      {status.failed && <button disabled={busy} onClick={() => run(() => storage.flush())}>Retry save</button>}
      <button className="soft" onClick={download}>Export data</button>
      <button className="soft" disabled={busy} onClick={() => run(async () => {
        await storage.flush();
        await request("/api/account/logout", "POST", {});
        clear();
      })}>Sign out</button>
      <button className="soft" disabled={busy} onClick={() => setConfirmDelete(!confirmDelete)}>Delete account</button>
      {confirmDelete && <form onSubmit={event => {
        event.preventDefault();
        const password = new FormData(event.currentTarget).get("password");
        void run(async () => { await request("/api/account", "DELETE", { password }); clear(); });
      }}><label>Confirm account deletion with your password<input type="password" name="password" required /></label>
        <button disabled={busy}>Permanently delete</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      </div>
    </aside>
    <fieldset disabled={busy}>{children(storage, "Account workspace")}</fieldset>
  </>;
}
