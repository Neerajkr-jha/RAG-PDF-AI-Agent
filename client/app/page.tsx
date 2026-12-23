"use client";

import { useAuth, useUser, UserButton } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Layers, Menu, Moon, Sun, Trash2, X } from "lucide-react";
import Chat from "./components/chat";
import FileUpload from "./components/file-upload";

export type Pdf = {
  id: string; name: string; state: string; pages?: number; progress: number;
};
export type RequestApi = (path: string, init?: RequestInit) => Promise<Response>;

export default function Home() {
  const { userId } = useAuth();
  return userId ? <Workspace key={userId} /> : null;
}

function Workspace() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const [docs, setDocs] = useState<Pdf[]>([]);
  const [selected, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Pdf | null>(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [light, setLight] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = docs.find(doc => doc.id === selected) ?? docs[0];
  const pending = docs.some(doc => !["completed", "failed"].includes(doc.state));

  const request: RequestApi = useCallback(async (path: string, init?: RequestInit) => {
    const token = await getToken();
    if (!token) throw new Error("Please sign in again.");
    const response = await fetch("http://localhost:8000" + path, {
      ...init, cache: "no-store", headers: { Authorization: "Bearer " + token },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Request failed. Please retry.");
    }
    return response;
  }, [getToken]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await request("/documents", { signal });
      const files: Pdf[] = await result.json();
      if (!signal?.aborted) {
        setDocs(files);
        select(previous => files.some(f => f.id === previous) ? previous : files[0]?.id || "");
      }
    } catch (err) {
      if (!signal?.aborted) setError(String(err));
    }
  }, [request]);

  useEffect(() => {
    setLight(localStorage.getItem("folio-theme") === "light");
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (!busy) refresh(controller.signal);
    const timer = pending && !busy ? setInterval(() => refresh(controller.signal), 2500) : undefined;
    return () => { controller.abort(); clearInterval(timer); };
  }, [busy, pending, refresh]);

  async function upload(file: File) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("pdf", file);
      const response = await request("/upload/pdf", { method: "POST", body });
      select((await response.json()).jobId);
      setMenu(false);
    } catch (err) { setError(String(err)); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!removing || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/documents/" + removing.id, { method: "DELETE" });
      setDocs(old => old.filter(doc => doc.id !== removing.id));
    } catch (err) { setError(String(err)); }
    finally {
      dialog.current?.close();
      setRemoving(null);
      setBusy(false);
    }
  }

  return <div className={light ? "folio light" : "folio"}>
    {menu && <button className="scrim" aria-label="Close uploads" onClick={() => setMenu(false)} />}
    <aside className={menu ? "library open" : "library"}>
      <div className="brand"><Layers size={26} /> ReadMe
        <button className="icon mobile" aria-label="Close sidebar" onClick={() => setMenu(false)}><X /></button>
      </div>
      <FileUpload onFile={upload} busy={busy && !removing} />
      <h2>My uploads <span>{docs.length}</span></h2>
      <div className="files">
        {!docs.length && <p className="no-files">Your uploaded PDFs will appear here.</p>}
        {docs.map(doc => {
          const ready = doc.state === "completed";
          const failed = doc.state === "failed";
          return <div key={doc.id} className={current?.id === doc.id ? "file active" : "file"}>
            <button className="select-file" aria-pressed={current?.id === doc.id} title={doc.name}
              onClick={() => { select(doc.id); setMenu(false); }}>
              <FileText /><span><strong>{doc.name}</strong>
              <small>{ready ? doc.pages ? doc.pages + (doc.pages === 1 ? " page" : " pages") : "Ready"
                : failed ? "Indexing failed" : doc.progress ? "Indexing · " + doc.progress + "%" : "Processing…"}</small></span>
            </button>
            <button className="icon trash" disabled={busy || (!ready && !failed)}
              title={ready || failed ? "Remove PDF" : "Wait for indexing to finish"}
              aria-label={"Remove " + doc.name} onClick={() => { setRemoving(doc); dialog.current?.showModal(); }}>
              <Trash2 />
            </button>
          </div>;
        })}
      </div>
      <div className="account"><UserButton /><span>{user?.fullName || user?.primaryEmailAddress?.emailAddress || "My account"}</span></div>
    </aside>
    <main>
      <header>
        <button className="icon mobile" aria-label="Show uploads" onClick={() => setMenu(true)}><Menu /></button>
        <FileText /><strong>{current?.name ?? "PDF chat"}</strong>
        <button className="icon theme" aria-label={light ? "Use dark mode" : "Use light mode"}
          onClick={() => { localStorage.setItem("folio-theme", light ? "dark" : "light"); setLight(!light); }}>
          {light ? <Moon /> : <Sun />}
        </button>
      </header>
      {error && <div role="alert" className="notice">{error}
        <button onClick={() => { setError(""); refresh(); }}>Refresh</button></div>}
      <Chat key={current?.id} pdf={current} request={request} />
    </main>
    <dialog ref={dialog} aria-labelledby="remove-title" onCancel={() => setRemoving(null)}>
      <h2 id="remove-title">Remove PDF?</h2>
      <p>This permanently deletes <b>{removing?.name}</b> and its indexed passages.</p>
      <div><button disabled={busy} onClick={() => { dialog.current?.close(); setRemoving(null); }}>Cancel</button>
      <button className="danger" disabled={busy} onClick={remove}>{busy ? "Removing…" : "Remove PDF"}</button></div>
    </dialog>
  </div>;
}
