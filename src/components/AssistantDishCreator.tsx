"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Mic, MicOff, Search, Sparkles, Utensils, X } from "lucide-react";

type Draft = { form: Record<string, unknown>; missing: string[]; name: string; categories?: string[] };
type Analysis = { dishes: Draft[]; questions: string[]; missingFields: string[] };
type ChatImage = { mimeType: "image/jpeg" | "image/png" | "image/webp"; data: string; dataUrl: string; name: string };
type Citation = { title: string; url: string };
type ChatMessage = { role: "user" | "assistant"; content: string; images?: ChatImage[]; imageSearchWidget?: string; citations?: Citation[] };
type Status = { keyConfigured: boolean; detectionError: string; models: { name: string; status: string; until: string | null; reason: string }[]; lastUsedModel: string; callsToday: number; adminCallsToday: number; clientCallsToday: number };
type SpeechResult = { transcript: string };
type SpeechEvent = { results: ArrayLike<ArrayLike<SpeechResult>> };
type SpeechRecognitionLike = { lang: string; interimResults: boolean; onresult: ((event: SpeechEvent) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

export function AssistantDishCreator({ initialStatus }: { initialStatus: Status }) {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<"create" | "chat">("create");
  const [source, setSource] = useState("");
  const [answers, setAnswers] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [pendingImages, setPendingImages] = useState<ChatImage[]>([]);
  const [listening, setListening] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const chatNoticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight; }, [chatMessages, chatBusy, workspace]);
  useEffect(() => () => { recognitionRef.current?.stop(); }, []);
  useEffect(() => { if (error || message) noticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [error, message]);
  useEffect(() => { if (chatError) chatNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [chatError]);

  async function analyze() {
    setBusy(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "analyze", text: source, answers }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "Analyse impossible."); return; }
      setResult(d);
    } catch { setError("Connexion impossible avec le serveur. Réessayez."); }
    finally { setBusy(false); }
  }
  async function createDrafts() {
    if (!result?.dishes.length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", dishes: result.dishes }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "Création des brouillons impossible."); return; }
      setMessage(`${d.count} brouillon(s) créé(s). Vous pouvez les retrouver dans Gestion du restaurant.`);
      setResult(null); setAnswers(""); router.refresh();
    } catch { setError("Connexion impossible avec le serveur. Réessayez."); }
    finally { setBusy(false); }
  }

  async function addImages(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, 2 - pendingImages.length);
    const accepted: ChatImage[] = [];
    for (const file of selected) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setChatError("Formats acceptés : JPG, PNG et WebP."); continue; }
      if (file.size > 1.4 * 1024 * 1024) { setChatError("Chaque image doit faire 1,4 Mo maximum pour être envoyée de façon fiable."); continue; }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || "")); reader.onerror = () => reject(new Error("Lecture impossible")); reader.readAsDataURL(file);
      }).catch(() => "");
      if (!dataUrl) { setChatError(`Impossible de lire ${file.name}.`); continue; }
      accepted.push({ mimeType: file.type as ChatImage["mimeType"], data: dataUrl.split(",")[1] || "", dataUrl, name: file.name });
    }
    setPendingImages((current) => [...current, ...accepted].slice(0, 2));
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function toggleVoice() {
    if (listening) { recognitionRef.current?.stop(); return; }
    const w = window as Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Speech) { setChatError("La saisie vocale n'est pas prise en charge par ce navigateur. Vous pouvez utiliser le clavier ou un navigateur compatible."); return; }
    const recognition = new Speech();
    recognition.lang = "fr-FR"; recognition.interimResults = false;
    recognition.onresult = (event) => {
      const spoken = Array.from(event.results).map((result) => result[0]?.transcript || "").join(" ").trim();
      if (spoken) setChatInput((current) => `${current}${current ? " " : ""}${spoken}`);
    };
    recognition.onerror = () => { setChatError("La reconnaissance vocale a échoué. Réessayez ou saisissez votre message."); setListening(false); };
    recognition.onend = () => { setListening(false); recognitionRef.current = null; };
    recognitionRef.current = recognition; setChatError(""); setListening(true);
    try { recognition.start(); } catch { setListening(false); recognitionRef.current = null; setChatError("Impossible de démarrer le microphone."); }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    const content = chatInput.trim() || (pendingImages.length ? "Analyse cette ou ces images et explique-moi ce que tu observes." : "");
    if ((!content && !pendingImages.length) || chatBusy) return;
    const next: ChatMessage[] = [...chatMessages, { role: "user", content, ...(pendingImages.length ? { images: pendingImages } : {}) }];
    setChatMessages(next); setChatInput(""); setChatBusy(true); setChatError("");
    const payloadMessages = next.map((m, index) => ({
      role: m.role,
      content: m.content,
      ...(index === next.length - 1 && m.images?.length ? { images: m.images.map(({ mimeType, data }) => ({ mimeType, data })) } : {}),
    }));
    setPendingImages([]);
    try {
      const r = await fetch("/api/admin/ai/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: payloadMessages, search: searchEnabled }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setChatError(d.error || "Gemini n'a pas pu répondre."); return; }
      setChatMessages((current) => [...current, { role: "assistant", content: String(d.reply || "Je n'ai pas reçu de réponse exploitable."), ...(d.imageSearchWidget ? { imageSearchWidget: String(d.imageSearchWidget) } : {}), ...(Array.isArray(d.citations) ? { citations: d.citations } : {}) }]);
    } catch { setChatError("Connexion impossible avec le serveur. Vérifiez votre connexion et réessayez."); }
    finally { setChatBusy(false); }
  }

  return <div style={{ display: "grid", gap: "1rem", maxWidth: 960 }}>
    <section className="panel" style={{ display: "grid", gap: ".7rem" }}>
      <div><h1 style={{ fontSize: "1.7rem", margin: 0 }}>Assistant IA</h1><p className="muted" style={{ margin: ".35rem 0 0" }}>Choisissez votre espace de travail.</p><small className="muted">Clé Gemini : {initialStatus.keyConfigured ? "configurée" : "absente"}</small></div>
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
        <button type="button" className={`btn ${workspace === "create" ? "btn-primary" : "btn-light"}`} onClick={() => setWorkspace("create")}><Utensils size={17} /> Création de plats</button>
        <button type="button" className={`btn ${workspace === "chat" ? "btn-primary" : "btn-light"}`} onClick={() => setWorkspace("chat")}><Sparkles size={17} /> Discussion générale</button>
      </div>
    </section>

    {workspace === "chat" ? <section className="panel">
      <h2 style={{ marginTop: 0 }}>Discussion générale avec Gemini</h2>
      <p className="muted" style={{ marginTop: 0 }}>Posez vos questions, joignez des images ou activez la recherche web et images pour obtenir des résultats illustrés.</p>
      <div ref={chatScrollRef} aria-live="polite" style={{ display: "grid", gap: ".75rem", maxHeight: 520, overflowY: "auto", padding: ".25rem 0", scrollBehavior: "smooth" }}>
        {chatMessages.length === 0 && <p className="muted" style={{ margin: 0 }}>Exemple : « Recherche des idées de présentation pour un restaurant africain et montre-moi des images. »</p>}
        {chatMessages.map((m, i) => <div key={i} style={{ justifySelf: m.role === "user" ? "end" : "stretch", width: "fit-content", maxWidth: "96%", background: m.role === "user" ? "var(--sand)" : "var(--surface, #fff)", border: "1px solid var(--line)", borderRadius: 13, padding: ".75rem .9rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          <strong style={{ display: "block", fontSize: ".76rem", marginBottom: ".3rem" }}>{m.role === "user" ? "Vous" : "Gemini"}</strong>
          {m.content}
          {m.images?.length ? <div style={{ display: "flex", gap: ".45rem", flexWrap: "wrap", marginTop: ".5rem" }}>{m.images.map((img, n) => <img key={`${img.name}-${n}`} src={img.dataUrl} alt={img.name} style={{ width: 110, height: 90, objectFit: "cover", borderRadius: 9, border: "1px solid var(--line)" }} />)}</div> : null}
          {m.imageSearchWidget ? <div style={{ marginTop: ".7rem", border: "1px solid var(--line)", borderRadius: 10, overflow: "hidden", background: "#fff" }}><div style={{ padding: ".45rem .65rem", fontSize: ".76rem", fontWeight: 800, borderBottom: "1px solid var(--line)" }}>Images trouvées par Google</div><iframe title="Images trouvées dans la recherche Google" srcDoc={m.imageSearchWidget} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" style={{ display: "block", width: "100%", height: 390, border: 0, background: "#fff" }} /></div> : null}
          {m.citations?.length ? <div style={{ display: "grid", gap: ".2rem", marginTop: ".6rem", fontSize: ".78rem" }}><strong>Sources consultées</strong>{m.citations.map((c) => <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--flame)", overflowWrap: "anywhere" }}>{c.title}</a>)}</div> : null}
        </div>)}
        {chatBusy && <p className="muted">Gemini prépare sa réponse…</p>}
      </div>
      {chatError && <div ref={chatNoticeRef} className="err" role="alert">{chatError}</div>}
      <form onSubmit={sendChat} style={{ display: "grid", gap: ".55rem", marginTop: ".75rem" }}>
        <label htmlFor="gemini-chat-input">Votre message</label>
        <textarea id="gemini-chat-input" rows={3} value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Écrivez librement à Gemini…" />
        {pendingImages.length > 0 && <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>{pendingImages.map((img, i) => <div key={`${img.name}-${i}`} style={{ position: "relative" }}><img src={img.dataUrl} alt={img.name} style={{ width: 82, height: 70, objectFit: "cover", borderRadius: 8 }} /><button type="button" aria-label={`Retirer ${img.name}`} onClick={() => setPendingImages((items) => items.filter((_, index) => index !== i))} style={{ position: "absolute", top: 2, right: 2, border: 0, borderRadius: "50%", background: "#fff", width: 23, height: 23, cursor: "pointer" }}><X size={14} /></button></div>)}</div>}
        <div style={{ display: "flex", gap: ".5rem", alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-light btn-sm" onClick={() => fileInputRef.current?.click()} disabled={chatBusy || pendingImages.length >= 2}><ImagePlus size={16} /> Ajouter une image</button>
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void addImages(e.target.files)} />
          <button type="button" className="btn btn-light btn-sm" onClick={toggleVoice} disabled={chatBusy}>{listening ? <MicOff size={16} /> : <Mic size={16} />}{listening ? "Arrêter" : "Parler"}</button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: ".35rem", margin: 0, fontSize: ".82rem" }}><input type="checkbox" checked={searchEnabled} onChange={(e) => setSearchEnabled(e.target.checked)} /> <Search size={15} /> Recherche web + images</label>
          <span style={{ flex: 1 }} />
          <button className="btn btn-primary" disabled={chatBusy || (!chatInput.trim() && !pendingImages.length)}>{chatBusy ? "Envoi…" : "Envoyer"}</button>
          {chatMessages.length > 0 && <button type="button" className="btn btn-light btn-sm" disabled={chatBusy} onClick={() => { setChatMessages([]); setChatError(""); }}>Nouvelle discussion</button>}
        </div>
        <small className="muted">Images JPG, PNG ou WebP · 1,4 Mo maximum chacune · 2 images par message. La recherche peut dépendre des droits et quotas de votre compte Google AI.</small>
      </form>
    </section> : <>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Créer des plats avec Gemini</h2>
        <p className="muted">Décrivez un ou plusieurs plats. L'assistant répartit les informations dans les champs du formulaire actuel. Il n'invente aucun prix, aucune option et aucune spécialité.</p>
        {(error || message) && <div ref={noticeRef}>{error && <div className="err" role="alert">{error}</div>}{message && <div className="okmsg" role="status">{message}</div>}</div>}
        <label htmlFor="ai-dish-text">Texte du menu ou description des plats</label>
        <textarea id="ai-dish-text" rows={9} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ex. : Fufu igname et manioc, prix de 1 000 à 3 000 FCFA. Sauces arachide et tomate gratuites. Poulet en supplément de 500 à 1 500 FCFA…" />
        <small className="muted">Vous pouvez décrire plusieurs plats dans un même message. Les informations manquantes seront signalées, sans inventer de prix ni d’options.</small>
        {result?.questions?.length ? <div style={{ marginTop: "1rem", padding: ".8rem", border: "1px solid var(--line)", borderRadius: 12 }}>
          <strong>Quelques précisions nécessaires</strong><ol>{result.questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
          <label htmlFor="ai-answers">Vos réponses (en un seul message)</label><textarea id="ai-answers" rows={3} value={answers} onChange={(e) => setAnswers(e.target.value)} placeholder="Répondez ici aux questions…" />
        </div> : null}
        <button type="button" className="btn btn-primary" style={{ marginTop: ".8rem" }} disabled={busy || !source.trim()} onClick={analyze}>{busy ? "Analyse en cours…" : result ? "Analyser à nouveau avec les précisions" : "Analyser le texte"}</button>
      </section>
      {result && <section className="panel">
        <h2 style={{ marginTop: 0 }}>Récapitulatif avant création</h2>
        <p className="muted">Vérifiez les informations reconnues. Les photos et vidéos seront ajoutées ensuite dans chaque fiche de brouillon.</p>
        {result.dishes.map((d, i) => <article key={i} style={{ padding: ".8rem 0", borderBottom: "1px solid var(--line)" }}>
          <h3 style={{ margin: "0 0 .4rem" }}>{d.name || "Brouillon sans nom"}</h3><p style={{ margin: ".2rem 0" }}>{String(d.form.description || "Description non fournie")}</p>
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
    </>}
  </div>;
}
