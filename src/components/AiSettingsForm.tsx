"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AiSettings } from "@/lib/settings";

type Status = { keyConfigured: boolean; detectionError: string; models: { name: string; status: string; until: string | null; reason: string }[]; lastUsedModel: string; callsToday: number; adminCallsToday: number; clientCallsToday: number };

export function AiSettingsForm({ initial, initialStatus }: { initial: AiSettings; initialStatus: Status }) {
  const router = useRouter();
  const [ai, setAi] = useState(initial);
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (message || error) noticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [message, error]);
  async function save() {
    setBusy(true); setMessage(""); setError("");
    try {
      const r = await fetch("/api/admin/ai/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ai) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "Enregistrement impossible."); return; }
      setMessage("Paramètres IA enregistrés."); router.refresh();
    } catch { setError("Connexion impossible. Réessayez."); }
    finally { setBusy(false); }
  }
  async function test() {
    setTesting(true); setMessage(""); setError("");
    try {
      const r = await fetch("/api/admin/ai/status", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "Test de connexion impossible."); return; }
      setStatus(d.status); setMessage("Connexion Gemini réussie.");
    } catch { setError("Connexion impossible avec Gemini."); }
    finally { setTesting(false); }
  }
  return <div style={{ display: "grid", gap: "1rem", maxWidth: 850 }}>
    <section className="panel">
      <h1 style={{ fontSize: "1.7rem", marginTop: 0 }}>Paramètres IA</h1>
      <p className="muted">Tous les réglages de Gemini sont regroupés ici. La clé API reste dans les variables d'environnement du serveur et n'est jamais affichée.</p>
      {(message || error) && <div ref={noticeRef}>{message && <div className="okmsg" role="status">{message}</div>}{error && <div className="err" role="alert">{error}</div>}</div>}
      <h3>Activation des assistants</h3>
      <div className="check"><input id="ai-enabled" type="checkbox" checked={ai.enabled} onChange={(e) => setAi({ ...ai, enabled: e.target.checked })} /><label htmlFor="ai-enabled"><strong>Activer l'assistant IA</strong></label></div>
      <div className="check"><input id="ai-admin" type="checkbox" checked={ai.adminEnabled} disabled={!ai.enabled} onChange={(e) => setAi({ ...ai, adminEnabled: e.target.checked })} /><label htmlFor="ai-admin">Autoriser l'IA dans l'administration (création de plats et discussion générale)</label></div>
      <div className="check"><input id="ai-client" type="checkbox" checked={ai.customerEnabled} disabled={!ai.enabled} onChange={(e) => setAi({ ...ai, customerEnabled: e.target.checked })} /><label htmlFor="ai-client">Autoriser l'aide IA pour les clients</label></div>
      <h3 style={{ marginTop: "1.4rem" }}>Modèles Gemini</h3>
      <label htmlFor="ai-model">Modèle préféré</label>
      <select id="ai-model" value={ai.preferredModel} onChange={(e) => setAi({ ...ai, preferredModel: e.target.value })}>
        <option value="">Automatique (recommandé)</option>
        {status.models.map((model) => <option key={model.name} value={model.name}>{model.name}</option>)}
        {ai.preferredModel && !status.models.some((model) => model.name === ai.preferredModel) && <option value={ai.preferredModel}>{ai.preferredModel} (saisie existante)</option>}
      </select>
      <p className="muted" style={{ fontSize: ".82rem" }}>En mode automatique, le serveur détecte les modèles compatibles et bascule vers un autre modèle si nécessaire.</p>
      <h3 style={{ marginTop: "1.4rem" }}>Limites d'utilisation quotidiennes</h3>
      <div className="row2">
        <div><label>Appels administration / jour</label><input type="number" min={1} max={10000} value={ai.adminDailyLimit} onChange={(e) => setAi({ ...ai, adminDailyLimit: Number(e.target.value) })} /></div>
        <div><label>Appels par client / jour</label><input type="number" min={1} max={1000} value={ai.customerDailyLimit} onChange={(e) => setAi({ ...ai, customerDailyLimit: Number(e.target.value) })} /></div>
        <div><label>Plafond global / jour</label><input type="number" min={1} max={50000} value={ai.globalDailyLimit} onChange={(e) => setAi({ ...ai, globalDailyLimit: Number(e.target.value) })} /></div>
      </div>
      <button type="button" className="btn btn-primary" style={{ marginTop: "1.1rem" }} onClick={() => void save()} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer les paramètres IA"}</button>
    </section>
    <section className="panel">
      <h2 style={{ marginTop: 0 }}>État de la connexion</h2>
      <div className="total"><span>Clé API Gemini</span><strong className={status.keyConfigured ? "st green" : "st amber"}>{status.keyConfigured ? "Configurée" : "Absente"}</strong></div>
      <div className="total"><span>Appels aujourd'hui</span><strong>{status.callsToday} / {ai.globalDailyLimit}</strong></div>
      <div className="total"><span>Appels administration</span><strong>{status.adminCallsToday} / {ai.adminDailyLimit}</strong></div>
      <div className="total"><span>Appels clients</span><strong>{status.clientCallsToday}</strong></div>
      {status.lastUsedModel && <div className="total"><span>Dernier modèle utilisé</span><strong>{status.lastUsedModel}</strong></div>}
      {status.detectionError && <p className="muted">{status.detectionError}</p>}
      {status.models.length > 0 && <div style={{ marginTop: ".6rem" }}>{status.models.map((model) => <div className="total" key={model.name}><span>{model.name}</span><span className={`st ${model.status === "OK" ? "green" : "amber"}`}>{model.status}{model.until ? ` — ${new Date(model.until).toLocaleString("fr-FR")}` : ""}</span></div>)}</div>}
      <button type="button" className="btn btn-light" style={{ marginTop: ".8rem" }} onClick={test} disabled={testing || !ai.enabled || !ai.adminEnabled}>{testing ? "Test en cours…" : "Tester la connexion Gemini"}</button>
    </section>
  </div>;
}
