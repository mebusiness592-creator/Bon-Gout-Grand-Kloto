"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Draft = { form: Record<string, unknown>; missing: string[]; name: string; categories?: string[] };
type Analysis = { dishes: Draft[]; questions: string[]; missingFields: string[] };
type ChatMessage = { role: "user" | "assistant"; content: string };
type Status = { keyConfigured: boolean; detectionError: string; models: { name: string; status: string; until: string | null; reason: string }[]; lastUsedModel: string; callsToday: number; adminCallsToday: number; clientCallsToday: number };

export function AssistantDishCreator({ initialStatus }: { initialStatus: Status }) {
  const router = useRouter();
  const [source, setSource] = useState("");
  const [answers, setAnswers] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");

  async function refreshStatus() {
    const r = await fetch("/api/admin/ai/status", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (r.ok) setStatus(d);
  }
  useEffect(() => { void refreshStatus(); }, []);

  async function analyze() {
    setBusy(true); setError(""); setMessage("");
    const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "analyze", text: source, answers }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error || "Analyse impossible."); return; }
    setResult(d); await refreshStatus();
  }
  async function createDrafts() {
    if (!result?.dishes.length) return;
    setBusy(true); setError(""); setMessage("");
    const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", dishes: result.dishes }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error || "Création des brouillons impossible."); return; }
    setMessage(`${d.count} brouillon(s) créé(s). Vous pouvez les retrouver dans Gestion du restaurant.`);
    setResult(null); setAnswers(""); router.refresh();
  }
  async function test() {
    setTesting(true); setError(""); setMessage("");
    const r = await fetch("/api/admin/ai/status", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setTesting(false);
    if (!r.ok) setError(d.error || "Test de connexion impossible.");
    else { setStatus(d.status); setMessage("Connexion Gemini réussie."); }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const content = chatInput.trim();
    if (!content || chatBusy) return;
    const next = [...chatMessages, { role: "user" as const, content }];
    setChatMessages(next); setChatInput(""); setChatBusy(true); setChatError("");
    try {
      const r = await fetch("/api/admin/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setChatError(d.error || "Gemini n'a pas pu répondre."); return; }
      setChatMessages((current) => [...current, { role: "assistant", content: String(d.reply || "Je n'ai pas reçu de réponse exploitable.") }]);
      await refreshStatus();
    } catch {
      setChatError("Connexion impossible avec le serveur. Vérifiez votre connexion et réessayez.");
    } finally {
      setChatBusy(false);
    }
  }

  return <div style={{ display: "grid", gap: "1rem", maxWidth: 900 }}>
    <section className="panel">
      <h1 style={{ fontSize: "1.7rem", marginTop: 0 }}>Assistant IA — conversation et création de plats</h1>
      <p className="muted">Décrivez un ou plusieurs plats en texte libre. L'assistant répartit les informations dans les champs du formulaire actuel. Il ne crée aucun prix, aucune option et aucune spécialité de sa propre initiative.</p>
      <div className="total"><span>Clé API Gemini</span><strong className={status.keyConfigured ? "st green" : "st amber"}>{status.keyConfigured ? "Configurée" : "Absente"}</strong></div>
      <div className="total"><span>Modèles détectés</span><strong>{status.models.length}</strong></div>
      <div className="total"><span>Appels aujourd'hui</span><strong>{status.callsToday} / limite globale</strong></div>
      {status.lastUsedModel && <div className="total"><span>Dernier modèle utilisé</span><strong>{status.lastUsedModel}</strong></div>}
      {status.detectionError && <p className="muted">{status.detectionError}</p>}
      {status.models.length > 0 && <div style={{ marginTop: ".6rem" }}>{status.models.map((m) => <div className="total" key={m.name}><span>{m.name}</span><span className={`st ${m.status === "OK" ? "green" : "amber"}`}>{m.status}{m.until ? ` — ${new Date(m.until).toLocaleString("fr-FR")}` : ""}</span></div>)}</div>}
      <button type="button" className="btn btn-light" style={{ marginTop: ".8rem" }} onClick={test} disabled={testing}>{testing ? "Test en cours…" : "Tester la connexion"}</button>
    </section>

    <section className="panel">
      <h2 style={{ marginTop: 0 }}>Discuter avec Gemini</h2>
      <p className="muted">Posez vos questions et poursuivez la discussion naturellement. Vous pouvez envoyer des messages longs ; la conversation reste visible pendant votre session sur cette page.</p>
      <div aria-live="polite" style={{ display: "grid", gap: ".65rem", maxHeight: 420, overflowY: "auto", padding: ".2rem 0" }}>
        {chatMessages.length === 0 && <p className="muted" style={{ margin: 0 }}>Exemple : « Aide-moi à organiser les commandes et à améliorer le fonctionnement du restaurant. »</p>}
        {chatMessages.map((m, i) => <div key={i} style={{ justifySelf: m.role === "user" ? "end" : "stretch", maxWidth: "95%", background: m.role === "user" ? "var(--sand)" : "var(--surface, #fff)", border: "1px solid var(--line)", borderRadius: 12, padding: ".7rem .85rem", whiteSpace: "pre-wrap" }}>
          <strong style={{ display: "block", fontSize: ".76rem", marginBottom: ".25rem" }}>{m.role === "user" ? "Vous" : "Gemini"}</strong>{m.content}
        </div>)}
        {chatBusy && <p className="muted">Gemini réfléchit…</p>}
      </div>
      {chatError && <div className="err" role="alert">{chatError}</div>}
      <form onSubmit={sendChat} style={{ display: "grid", gap: ".55rem", marginTop: ".7rem" }}>
        <label htmlFor="gemini-chat-input">Votre message</label>
        <textarea id="gemini-chat-input" rows={3} value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Écrivez librement à Gemini…" />
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
          <button className="btn btn-primary" disabled={chatBusy || !chatInput.trim()}>{chatBusy ? "Envoi…" : "Envoyer le message"}</button>
          {chatMessages.length > 0 && <button type="button" className="btn btn-light" disabled={chatBusy} onClick={() => { setChatMessages([]); setChatError(""); }}>Nouvelle conversation</button>}
        </div>
      </form>
    </section>

    <section className="panel">
      <h2 style={{ marginTop: 0 }}>Décrire les plats</h2>
      {error && <div className="err" role="alert">{error}</div>}{message && <div className="okmsg">{message}</div>}
      <label htmlFor="ai-dish-text">Texte du menu ou description des plats</label>
      <textarea id="ai-dish-text" rows={9} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ex. : Fufu igname et manioc, prix de 1 000 à 3 000 FCFA. Sauces arachide et tomate gratuites. Poulet en supplément de 500 à 1 500 FCFA…" />
      <small className="muted">Vous pouvez décrire plusieurs plats dans un même message. Les informations manquantes seront signalées, sans inventer de prix ni d’options.</small>
      {result?.questions?.length ? <div style={{ marginTop: "1rem", padding: ".8rem", border: "1px solid var(--line)", borderRadius: 12 }}>
        <strong>Quelques précisions nécessaires</strong>
        <ol>{result.questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
        <label htmlFor="ai-answers">Vos réponses (en un seul message)</label>
        <textarea id="ai-answers" rows={3} value={answers} onChange={(e) => setAnswers(e.target.value)} placeholder="Répondez ici aux questions…" />
      </div> : null}
      <button type="button" className="btn btn-primary" style={{ marginTop: ".8rem" }} disabled={busy || !source.trim()} onClick={analyze}>{busy ? "Analyse en cours…" : result ? "Analyser à nouveau avec les précisions" : "Analyser le texte"}</button>
    </section>

    {result && <section className="panel">
      <h2 style={{ marginTop: 0 }}>Récapitulatif avant création</h2>
      <p className="muted">Vérifiez les informations reconnues. Les photos et vidéos seront ajoutées ensuite dans chaque fiche de brouillon.</p>
      {result.dishes.map((d, i) => <article key={i} style={{ padding: ".8rem 0", borderBottom: "1px solid var(--line)" }}>
        <h3 style={{ margin: "0 0 .4rem" }}>{d.name || "Brouillon sans nom"}</h3>
        <p style={{ margin: ".2rem 0" }}>{String(d.form.description || "Description non fournie")}</p>
        <small className="muted">Spécialités : {d.categories?.join(", ") || "à compléter"} · Prix : {String(d.form.priceMin || "à compléter")}{d.form.priceMax ? ` à ${String(d.form.priceMax)} FCFA` : ""} · Variantes : {Array.isArray(d.form.variants) ? d.form.variants.length : 0} · Sauces : {Array.isArray(d.form.sauces) ? d.form.sauces.length : 0} · Accompagnements : {Array.isArray(d.form.extras) ? d.form.extras.length : 0}</small>
        {Array.isArray(d.form.variants) && d.form.variants.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Variantes :</strong> {(d.form.variants as { label?: string; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.priceMin ?? "prix à compléter"}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA)`).join(" · ")}</p>}
        {Array.isArray(d.form.sauces) && d.form.sauces.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Sauces :</strong> {(d.form.sauces as { label?: string; free?: boolean; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.free === true ? "gratuite" : v.priceMin === null || v.priceMin === undefined ? "prix à compléter" : `${v.priceMin}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA`})`).join(" · ")}</p>}
        {Array.isArray(d.form.extras) && d.form.extras.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Viandes / poissons / accompagnements :</strong> {(d.form.extras as { label?: string; free?: boolean; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.free === true ? "gratuit" : v.priceMin === null || v.priceMin === undefined ? "prix à compléter" : `${v.priceMin}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA`})`).join(" · ")}</p>}
        <small className="muted">Photos et vidéos : à ajouter manuellement après la création du brouillon.</small>
        {d.missing.length > 0 && <div style={{ marginTop: ".5rem", color: "#92400e" }}><strong>À compléter :</strong><ul>{d.missing.map((m, j) => <li key={j}>{m}</li>)}</ul></div>}
      </article>)}
      {result.missingFields.length > 0 && <div style={{ marginTop: ".8rem" }}><strong>Informations manquantes ou à vérifier</strong><ul>{result.missingFields.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
      {result.questions.length > 0 && <p className="muted">Répondez aux questions puis relancez l'analyse avant de créer les brouillons, afin de ne pas enregistrer une interprétation incertaine.</p>}
      <button type="button" className="btn btn-primary" disabled={busy || result.questions.length > 0} onClick={createDrafts}>{busy ? "Création…" : `Créer ${result.dishes.length} brouillon(s)`}</button>
    </section>}
  </div>;
}
