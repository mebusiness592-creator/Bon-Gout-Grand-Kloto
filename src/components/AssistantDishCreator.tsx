"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageUploader } from "./ImageUploader";
import { ImagePlus, Mic, Search, Sparkles, Utensils, X, Copy, Pencil, RotateCcw, Volume2, Play, Square } from "lucide-react";

type Draft = { form: Record<string, unknown>; missing: string[]; name: string; categories?: string[] };
type Analysis = { dishes: Draft[]; questions: string[]; missingFields: string[] };
type RetouchPreview = { productId: string; name: string; changedFields: string[]; before: Record<string, unknown>; after: Record<string, unknown>; patch: Record<string, unknown> };
type ChatImage = { mimeType: "image/jpeg" | "image/png" | "image/webp"; data: string; dataUrl: string; name: string };
type Citation = { title: string; url: string };
type ImageCandidate = { title: string; url: string };
type ChatMessage = { role: "user" | "assistant"; content: string; images?: ChatImage[]; imageSearchWidget?: string; citations?: Citation[]; imageCandidates?: ImageCandidate[] };
type Status = { keyConfigured: boolean; detectionError: string; models: { name: string; status: string; until: string | null; reason: string }[]; lastUsedModel: string; callsToday: number; adminCallsToday: number; clientCallsToday: number };
type SpeechResult = { transcript: string; isFinal?: boolean };
type SpeechEvent = { results: ArrayLike<ArrayLike<SpeechResult>> };
type SpeechRecognitionLike = { lang: string; interimResults: boolean; continuous?: boolean; onresult: ((event: SpeechEvent) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

export function AssistantDishCreator({ initialStatus }: { initialStatus: Status }) {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<"create" | "chat" | "edit">("create");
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
  const [pendingDraftImage, setPendingDraftImage] = useState("");
  const [imageTargetIndex, setImageTargetIndex] = useState(0);
  const [imageTargetProductId, setImageTargetProductId] = useState("");
  const [imageImportBusy, setImageImportBusy] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [existingProducts, setExistingProducts] = useState<{ id: string; name: string; available: boolean; images?: string[]; imageUrl?: string }[]>([]);
  const [editProductId, setEditProductId] = useState("");
  const [editInstruction, setEditInstruction] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editPreview, setEditPreview] = useState<RetouchPreview | null>(null);
  const [editDiagnosis, setEditDiagnosis] = useState("");
  const [pendingExistingImageUrl, setPendingExistingImageUrl] = useState("");
  const [pendingExistingProductId, setPendingExistingProductId] = useState("");
  const [listening, setListening] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const keepRecognitionOpen = useRef(false);
  const finalRecognitionCount = useRef(0);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [speechPlaying, setSpeechPlaying] = useState(false);
  const [speechPaused, setSpeechPaused] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const chatNoticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight; }, [chatMessages, chatBusy, workspace]);
  useEffect(() => {
    fetch("/api/admin/ai/dishes").then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(d.products)) setExistingProducts(d.products);
    }).catch(() => undefined);
  }, []);
  useEffect(() => () => { keepRecognitionOpen.current = false; if (silenceTimer.current) clearTimeout(silenceTimer.current); recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); }, []);
  useEffect(() => { if (error || message) noticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [error, message]);
  useEffect(() => { if (chatError) chatNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [chatError]);

  async function analyze() {
    setBusy(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "analyze", text: source, answers }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "Analyse impossible."); return; }
      if (pendingDraftImage && Array.isArray(d.dishes) && d.dishes[imageTargetIndex]) {
        d.dishes[imageTargetIndex].form.main = pendingDraftImage;
        setPendingDraftImage("");
      }
      setResult(d);
    } catch { setError("Connexion impossible avec le serveur. Réessayez."); }
    finally { setBusy(false); }
  }
  async function diagnoseExistingDish() {
    if (!editProductId || editInstruction.trim().length < 4 || editBusy) return;
    setEditBusy(true); setError(""); setEditDiagnosis(""); setMessage("");
    try {
      const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "diagnose", productId: editProductId, instruction: editInstruction }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Analyse impossible.");
      setEditDiagnosis(String(d.diagnosis || "Aucun diagnostic retourné."));
    } catch (error) { setError(error instanceof Error ? error.message : "Analyse impossible."); }
    finally { setEditBusy(false); }
  }

  async function modifyExistingDish() {
    if (!editProductId || editInstruction.trim().length < 4 || editBusy) return;
    setEditBusy(true); setError(""); setMessage(""); setEditPreview(null);
    try {
      const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "previewUpdate", productId: editProductId, instruction: editInstruction }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Analyse de retouche impossible.");
      setEditPreview(d as RetouchPreview);
      setMessage("Aperçu prêt. Aucune modification n'a encore été enregistrée.");
    } catch (error) { setError(error instanceof Error ? error.message : "Retouche impossible."); }
    finally { setEditBusy(false); }
  }

  async function confirmExistingDishUpdate() {
    if (!editPreview || editBusy) return;
    setEditBusy(true); setError(""); setMessage("");
    try {
      const r = await fetch("/api/admin/ai/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "commitUpdate", productId: editPreview.productId, patch: editPreview.patch }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Enregistrement des retouches impossible.");
      setMessage(`Le plat « ${d.name || "sélectionné"} » a été modifié. Champs enregistrés : ${(d.changedFields || []).join(", ")}.`);
      setEditPreview(null); setEditInstruction(""); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Enregistrement impossible."); }
    finally { setEditBusy(false); }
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
    if (listening) {
      keepRecognitionOpen.current = false;
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Speech) { setChatError("La saisie vocale n'est pas prise en charge par ce navigateur. Vous pouvez utiliser le clavier ou un navigateur compatible."); return; }

    const recognition = new Speech();
    const baseText = chatInput.trim();
    let lastTranscript = "";
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    recognition.lang = "fr-FR";
    recognition.interimResults = true;
    recognition.continuous = true;
    keepRecognitionOpen.current = true;
    finalRecognitionCount.current = 0;

    const stopAfterSilence = () => {
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      silenceTimer.current = setTimeout(() => {
        keepRecognitionOpen.current = false;
        if (restartTimer) clearTimeout(restartTimer);
        recognition.stop();
        setListening(false);
      }, 3000);
    };

    recognition.onresult = (event) => {
      const results = Array.from(event.results);
      lastTranscript = results.map((item) => item[0]?.transcript || "").join(" ").trim();
      const finalCount = results.filter((item) => item[0]?.isFinal).length;
      finalRecognitionCount.current = finalCount;
      if (lastTranscript) setChatInput(`${baseText}${baseText ? " " : ""}${lastTranscript}`);
      stopAfterSilence();
    };
    recognition.onerror = () => {
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      keepRecognitionOpen.current = false;
      setChatError("La reconnaissance vocale n'a pas abouti. Vérifiez l'autorisation du microphone et réessayez.");
      setListening(false);
    };
    recognition.onend = () => {
      if (keepRecognitionOpen.current) {
        if (lastTranscript) {
          const committed = `${baseText}${baseText ? " " : ""}${lastTranscript}`;
          setChatInput(committed);
        }
        restartTimer = window.setTimeout(() => {
          if (keepRecognitionOpen.current && recognitionRef.current === recognition) {
            try { recognition.start(); } catch {
              keepRecognitionOpen.current = false;
              if (silenceTimer.current) clearTimeout(silenceTimer.current);
              setListening(false);
              setChatError("La dictée s'est interrompue. Le texte déjà reconnu a été conservé.");
            }
          }
        }, 250);
      } else {
        if (silenceTimer.current) clearTimeout(silenceTimer.current);
        setListening(false);
        recognitionRef.current = null;
        if (lastTranscript) setChatInput(`${baseText}${baseText ? " " : ""}${lastTranscript}`);
      }
    };
    recognitionRef.current = recognition;
    setChatError("");
    setListening(true);
    stopAfterSilence();
    try { recognition.start(); }
    catch {
      keepRecognitionOpen.current = false;
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      setListening(false);
      recognitionRef.current = null;
      setChatError("Impossible de démarrer le microphone. Vérifiez son autorisation dans le navigateur.");
    }
  }

  function copyText(value: string) { void navigator.clipboard?.writeText(value).catch(() => setChatError("Copie impossible dans ce navigateur.")); }
  function speakText(value: string) {
    if (!("speechSynthesis" in window)) { setChatError("La lecture vocale n'est pas disponible dans ce navigateur."); return; }
    if (utteranceRef.current?.text === value && window.speechSynthesis.paused) {
      window.speechSynthesis.resume(); setSpeechPaused(false); setSpeechPlaying(true); return;
    }
    if (utteranceRef.current?.text === value && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause(); setSpeechPaused(true); return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value); utterance.lang = "fr-FR";
    utterance.onstart = () => { setSpeechPlaying(true); setSpeechPaused(false); };
    utterance.onend = utterance.onerror = () => { setSpeechPlaying(false); setSpeechPaused(false); utteranceRef.current = null; };
    utteranceRef.current = utterance; window.speechSynthesis.speak(utterance);
  }
  function stopSpeech() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    utteranceRef.current = null; setSpeechPlaying(false); setSpeechPaused(false);
  }

  async function importCandidate(url: string) {
    setImageImportBusy(true); setChatError("");
    try {
      const response = await fetch("/api/admin/ai/images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.url !== "string") throw new Error(data.error || "Importation impossible.");
      setImageUrlInput("");
      if (imageTargetProductId) {
        setPendingDraftImage("");
        setPendingExistingImageUrl(data.url);
        setPendingExistingProductId(imageTargetProductId);
        setMessage("Image importée dans Cloudinary. Vérifiez l'aperçu avant de remplacer l'image principale.");
        setImageTargetProductId("");
        setWorkspace("edit");
      } else {
        setPendingDraftImage(data.url);
        setResult((current) => current ? { ...current, dishes: current.dishes.map((dish, index) => index === imageTargetIndex ? { ...dish, form: { ...dish.form, main: data.url } } : dish) } : current);
        setMessage("Image importée dans Cloudinary et associée au brouillon sélectionné.");
      }
      setChatError("");
      setWorkspace("create");
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Importation impossible.");
    } finally { setImageImportBusy(false); }
  }

  async function confirmExistingImage() {
    if (!pendingExistingImageUrl || !pendingExistingProductId || imageImportBusy) return;
    const product = existingProducts.find((item) => item.id === pendingExistingProductId);
    const oldImages = product?.images?.length ? product.images : product?.imageUrl ? [product.imageUrl] : [];
    const images = [pendingExistingImageUrl, ...oldImages.filter((url) => url !== pendingExistingImageUrl)].slice(0, 8);
    setImageImportBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/plats/${encodeURIComponent(pendingExistingProductId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Impossible d'enregistrer l'image.");
      setMessage("Nouvelle image principale enregistrée. Les anciennes images ont été conservées dans la galerie.");
      setPendingExistingImageUrl(""); setPendingExistingProductId(""); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Enregistrement de l'image impossible."); }
    finally { setImageImportBusy(false); }
  }

  function setDraftImage(index: number, urls: string[]) {
    setResult((current) => current ? { ...current, dishes: current.dishes.map((dish, i) => i === index ? { ...dish, form: { ...dish.form, main: urls[0] || "" } } : dish) } : current);
  }

  async function sendChatMessage(content: string, baseMessages: ChatMessage[] = chatMessages, messageImages: ChatImage[] = pendingImages) {
    const clean = content.trim() || (messageImages.length ? "Analyse cette ou ces images et explique-moi ce que tu observes." : "");
    if ((!clean && !messageImages.length) || chatBusy) return;
    const next: ChatMessage[] = [...baseMessages, { role: "user", content: clean, ...(messageImages.length ? { images: messageImages } : {}) }];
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
      setChatMessages((current) => [...current, { role: "assistant", content: String(d.reply || "Je n'ai pas reçu de réponse exploitable."), ...(d.imageSearchWidget ? { imageSearchWidget: String(d.imageSearchWidget) } : {}), ...(Array.isArray(d.citations) ? { citations: d.citations } : {}), ...(Array.isArray(d.imageCandidates) ? { imageCandidates: d.imageCandidates } : {}) }]);
    } catch { setChatError("Connexion impossible avec le serveur. Vérifiez votre connexion et réessayez."); }
    finally { setChatBusy(false); }
  }
  async function sendChat(e: React.FormEvent) { e.preventDefault(); await sendChatMessage(chatInput); }
  function editChatMessage(index: number) {
    const item = chatMessages[index]; if (!item || item.role !== "user") return;
    setChatMessages((current) => current.slice(0, index)); setChatInput(item.content); setChatError("");
  }
  async function retryChatMessage(index: number) {
    const item = chatMessages[index]; if (!item || item.role !== "user" || chatBusy) return;
    await sendChatMessage(item.content, chatMessages.slice(0, index), item.images || []);
  }

  return <div style={{ display: "grid", gap: "1rem", maxWidth: 960 }}>
    <section className="panel" style={{ display: "grid", gap: ".7rem" }}>
      <div><h1 style={{ fontSize: "1.7rem", margin: 0 }}>Assistant IA</h1><p className="muted" style={{ margin: ".35rem 0 0" }}>Choisissez votre espace de travail.</p><small className="muted">Clé Gemini : {initialStatus.keyConfigured ? "configurée" : "absente"}</small></div>
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
        <button type="button" className={`btn ${workspace === "create" ? "btn-primary" : "btn-light"}`} onClick={() => setWorkspace("create")}><Utensils size={17} /> Création de plats</button>
        <button type="button" className={`btn ${workspace === "chat" ? "btn-primary" : "btn-light"}`} onClick={() => setWorkspace("chat")}><Sparkles size={17} /> Discussion générale</button>
        <button type="button" className={`btn ${workspace === "edit" ? "btn-primary" : "btn-light"}`} onClick={() => setWorkspace("edit")}><Pencil size={17} /> Retouche de plat existant</button>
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
          {m.imageCandidates?.length ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(125px,1fr))", gap: ".5rem", marginTop: ".6rem" }}><strong style={{ gridColumn: "1 / -1" }}>Images trouvées — choisissez celle à importer</strong>{m.imageCandidates.map((candidate) => <div key={candidate.url} style={{ border: "1px solid var(--line)", borderRadius: 9, padding: ".35rem" }}><img src={candidate.url} alt={candidate.title} loading="lazy" style={{ width: "100%", height: 95, objectFit: "cover", borderRadius: 6 }} /><small>{candidate.title}</small><button type="button" className="btn btn-light btn-sm" disabled={imageImportBusy} onClick={() => void importCandidate(candidate.url)}>{imageImportBusy ? "Import…" : "Utiliser cette image"}</button></div>)}</div> : null}
          <div className="site-ai-message-tools"><button type="button" title="Copier" aria-label="Copier le message" onClick={() => copyText(m.content)}><Copy size={14}/></button>{m.role === "user" ? <><button type="button" title="Modifier" aria-label="Modifier le message" onClick={() => editChatMessage(i)}><Pencil size={14}/></button><button type="button" title="Réessayer" aria-label="Réessayer ce message" disabled={chatBusy} onClick={() => void retryChatMessage(i)}><RotateCcw size={14}/></button></> : <><button type="button" title={speechPlaying && !speechPaused ? "Arrêter la lecture" : speechPaused ? "Reprendre la lecture" : "Écouter"} aria-label={speechPlaying && !speechPaused ? "Arrêter la lecture" : speechPaused ? "Reprendre la lecture" : "Lire la réponse à voix haute"} onClick={() => speechPlaying && !speechPaused ? stopSpeech() : speakText(m.content)}>{speechPlaying && !speechPaused ? <Square size={14} fill="currentColor"/> : speechPaused ? <Play size={14}/> : <Volume2 size={14}/>}</button></>}</div>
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
          <button type="button" className="btn btn-light btn-sm" onClick={toggleVoice} disabled={chatBusy} aria-label={listening ? "Arrêter la dictée" : "Parler"} title={listening ? "Arrêter la dictée" : "Parler"} style={listening ? { background: "#2563eb", color: "#fff", borderColor: "#2563eb", minWidth: 36, justifyContent: "center" } : undefined}>{listening ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}{listening ? "" : "Parler"}</button>
          <label style={{ display: "inline-flex", alignItems: "center", gap: ".35rem", margin: 0, fontSize: ".82rem" }}><input type="checkbox" checked={searchEnabled} onChange={(e) => setSearchEnabled(e.target.checked)} /> <Search size={15} /> Recherche web + images</label>
          <span style={{ flex: 1 }} />
          <button className="btn btn-primary" disabled={chatBusy || (!chatInput.trim() && !pendingImages.length)}>{chatBusy ? "Envoi…" : "Envoyer"}</button>
          {chatMessages.length > 0 && <button type="button" className="btn btn-light btn-sm" disabled={chatBusy} onClick={() => { setChatMessages([]); setChatError(""); }}>Nouvelle discussion</button>}
        </div>
        <small className="muted">Images JPG, PNG ou WebP · 1,4 Mo maximum chacune · 2 images par message. La recherche peut dépendre des droits et quotas de votre compte Google AI.</small>
      </form>
    </section> : workspace === "edit" ? <>
      <section className="panel" style={{ display: "grid", gap: ".65rem" }}>
        <h2 style={{ margin: 0 }}>Retoucher un plat existant avec l'IA</h2>
        <p className="muted" style={{ margin: 0 }}>Choisissez un plat déjà enregistré, puis décrivez précisément les changements à effectuer. L'IA conserve les options qui ne sont pas concernées.</p>
        <label htmlFor="ai-edit-product">Plat à retoucher</label>
        <select id="ai-edit-product" value={editProductId} onChange={(e) => setEditProductId(e.target.value)}>
          <option value="">Sélectionner un plat…</option>
          {existingProducts.map((item) => <option key={item.id} value={item.id}>{item.name}{item.available ? " · visible" : " · désactivé"}</option>)}
        </select>
        <label htmlFor="ai-edit-instruction">Retouches souhaitées</label>
        <textarea id="ai-edit-instruction" rows={3} value={editInstruction} onChange={(e) => setEditInstruction(e.target.value)} placeholder="Ex. : change la description, ajoute une variante, corrige le prix de la sauce…" />
        <button type="button" className="btn btn-primary" disabled={editBusy || !editProductId || editInstruction.trim().length < 4} onClick={() => void modifyExistingDish()}>{editBusy ? "Préparation de l’aperçu…" : "Préparer l’aperçu des retouches"}</button>
        <button type="button" className="btn btn-light" disabled={editBusy || !editProductId || editInstruction.trim().length < 4} onClick={() => void diagnoseExistingDish()}>{editBusy ? "Analyse…" : "Analyser sans modifier"}</button>
        {editDiagnosis && <div style={{ padding: ".8rem", border: "1px solid var(--line)", borderRadius: 10, whiteSpace: "pre-wrap" }}><strong>Diagnostic — aucune modification effectuée</strong><p style={{ marginBottom: 0 }}>{editDiagnosis}</p></div>}
        <button type="button" className="btn btn-light btn-sm" disabled={!editProductId} onClick={() => { setImageTargetProductId(editProductId); setSearchEnabled(true); setChatInput(`Recherche plusieurs images réutilisables correspondant exactement au plat « ${existingProducts.find((item) => item.id === editProductId)?.name || "sélectionné"} » afin que je puisse en choisir une.`); setWorkspace("chat"); }}>Rechercher une image pour ce plat</button>
        {pendingExistingImageUrl && <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: ".7rem", display: "grid", gap: ".5rem" }}>
          <strong>Aperçu de la nouvelle image principale</strong><img src={pendingExistingImageUrl} alt="Nouvelle image proposée" style={{ width: 180, height: 130, objectFit: "cover", borderRadius: 8 }} />
          <p className="muted" style={{ margin: 0 }}>L'image actuelle sera déplacée dans la galerie. Les autres photos seront conservées.</p>
          <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}><button type="button" className="btn btn-primary" disabled={imageImportBusy} onClick={() => void confirmExistingImage()}>{imageImportBusy ? "Enregistrement…" : "Confirmer cette image"}</button><button type="button" className="btn btn-light" onClick={() => { setPendingExistingImageUrl(""); setPendingExistingProductId(""); }}>Annuler</button></div>
        </div>}
        {editPreview && <div style={{ marginTop: ".8rem", padding: ".9rem", border: "1px solid var(--line)", borderRadius: 12, display: "grid", gap: ".6rem" }}>
          <h3 style={{ margin: 0 }}>Aperçu des modifications — {editPreview.name}</h3>
          <p className="muted" style={{ margin: 0 }}>Rien n'est encore enregistré. Vérifiez chaque ancienne et nouvelle valeur avant de confirmer.</p>
          {editPreview.changedFields.map((field) => <div key={field} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: ".5rem" }}>
            <div><strong>Avant · {field}</strong><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "var(--surface)", padding: ".6rem", borderRadius: 8 }}>{JSON.stringify(editPreview.before[field], null, 2) ?? "null"}</pre></div>
            <div><strong>Après · {field}</strong><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: "var(--surface)", padding: ".6rem", borderRadius: 8 }}>{JSON.stringify(editPreview.after[field], null, 2) ?? "null"}</pre></div>
          </div>)}
          <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary" disabled={editBusy} onClick={() => void confirmExistingDishUpdate()}>{editBusy ? "Enregistrement…" : "Confirmer et enregistrer"}</button>
            <button type="button" className="btn btn-light" disabled={editBusy} onClick={() => setEditPreview(null)}>Annuler l'aperçu</button>
          </div>
        </div>}
      </section>
    </> : <>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Créer des plats avec Gemini</h2>
        <p className="muted">Décrivez un ou plusieurs plats. L'assistant répartit les informations dans les champs du formulaire actuel. Il ne fabrique pas de prix ni d'options ; il peut rédiger une description neutre si elle manque.</p>
        {(error || message) && <div ref={noticeRef}>{error && <div className="err" role="alert">{error}</div>}{message && <div className="okmsg" role="status">{message}</div>}</div>}
        <label htmlFor="ai-dish-text">Texte du menu ou description des plats</label>
        <textarea id="ai-dish-text" rows={9} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Ex. : Fufu igname et manioc, prix de 1 000 à 3 000 FCFA. Sauces arachide et tomate gratuites. Poulet en supplément de 500 à 1 500 FCFA…" />
        <small className="muted">Vous pouvez décrire plusieurs plats dans un même message. Les informations manquantes seront signalées, sans inventer de prix ni d’options.</small>
        <div style={{ display: "grid", gap: ".35rem", marginTop: ".5rem" }}>
          <label htmlFor="ai-dish-image-url">Importer une image choisie sur Internet (URL de l'image)</label>
          <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
            <input id="ai-dish-image-url" type="url" value={imageUrlInput} onChange={(e) => setImageUrlInput(e.target.value)} placeholder="https://…/photo.jpg" style={{ flex: "1 1 280px" }} />
            <button type="button" className="btn btn-light" disabled={imageImportBusy || !imageUrlInput.trim()} onClick={() => void importCandidate(imageUrlInput.trim())}>{imageImportBusy ? "Importation…" : "Importer l'image"}</button>
          </div>
          <small className="muted">Tu peux aussi utiliser les images proposées dans la discussion avec recherche web, ou téléverser une photo depuis ton appareil dans le brouillon. Choisis une image que tu as le droit de réutiliser.</small>
        </div>
        {result?.questions?.length ? <div style={{ marginTop: "1rem", padding: ".8rem", border: "1px solid var(--line)", borderRadius: 12 }}>
          <strong>Quelques précisions nécessaires</strong><ol>{result.questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
          <label htmlFor="ai-answers">Vos réponses (en un seul message)</label><textarea id="ai-answers" rows={3} value={answers} onChange={(e) => setAnswers(e.target.value)} placeholder="Répondez ici aux questions…" />
        </div> : null}
        <button type="button" className="btn btn-primary" style={{ marginTop: ".8rem" }} disabled={busy || !source.trim()} onClick={analyze}>{busy ? "Analyse en cours…" : result ? "Analyser à nouveau avec les précisions" : "Analyser le texte"}</button>
      </section>
      {result && <section className="panel">
        <h2 style={{ marginTop: 0 }}>Récapitulatif avant création</h2>
        <p className="muted">Vérifiez les informations reconnues. Vous pouvez choisir ou importer une image principale pour chaque brouillon ; les vidéos pourront être ajoutées ensuite.</p>
        {result.dishes.map((d, i) => <article key={i} style={{ padding: ".8rem 0", borderBottom: "1px solid var(--line)" }}>
          <h3 style={{ margin: "0 0 .4rem" }}>{d.name || "Brouillon sans nom"}</h3><p style={{ margin: ".2rem 0" }}>{String(d.form.description || "Description non fournie")}</p><label>Image principale du plat</label><ImageUploader value={typeof d.form.main === "string" && d.form.main ? [d.form.main] : []} onChange={(urls) => setDraftImage(i, urls)} max={1} /><button type="button" className="btn btn-light btn-sm" onClick={() => { setImageTargetProductId(""); setImageTargetIndex(i); setSearchEnabled(true); setChatInput(`Recherche des images réutilisables qui correspondent exactement au plat « ${d.name} ». Présente plusieurs photos possibles pour que je puisse en choisir une.`); setWorkspace("chat"); }}>Rechercher des images pour ce plat</button>
          <small className="muted">Spécialités : {d.categories?.join(", ") || "à compléter"} · Prix : {String(d.form.priceMin || "à compléter")}{d.form.priceMax ? ` à ${String(d.form.priceMax)} FCFA` : ""} · Variantes : {Array.isArray(d.form.variants) ? d.form.variants.length : 0} · Sauces : {Array.isArray(d.form.sauces) ? d.form.sauces.length : 0} · Accompagnements : {Array.isArray(d.form.extras) ? d.form.extras.length : 0}</small>
          {Array.isArray(d.form.variants) && d.form.variants.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Variantes :</strong> {(d.form.variants as { label?: string; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.priceMin ?? "prix à compléter"}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA)`).join(" · ")}</p>}
          {Array.isArray(d.form.sauces) && d.form.sauces.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Sauces :</strong> {(d.form.sauces as { label?: string; free?: boolean; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.free === true ? "gratuite" : v.priceMin === null || v.priceMin === undefined ? "prix à compléter" : `${v.priceMin}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA`})`).join(" · ")}</p>}
          {Array.isArray(d.form.extras) && d.form.extras.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Viandes / poissons / accompagnements :</strong> {(d.form.extras as { label?: string; free?: boolean; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.free === true ? "gratuit" : v.priceMin === null || v.priceMin === undefined ? "prix à compléter" : `${v.priceMin}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA`})`).join(" · ")}</p>}
          {Array.isArray(d.form.drinks) && d.form.drinks.length > 0 && <p style={{ margin: ".35rem 0", fontSize: ".82rem" }}><strong>Boissons :</strong> {(d.form.drinks as { label?: string; free?: boolean; priceMin?: number | null; priceMax?: number | null }[]).map((v) => `${v.label || "Sans nom"} (${v.free === true ? "gratuite" : v.priceMin === null || v.priceMin === undefined ? "prix à compléter" : `${v.priceMin}${v.priceMax !== null && v.priceMax !== undefined ? `–${v.priceMax}` : ""} FCFA`})`).join(" · ")}</p>}
          <small className="muted">Image principale : {typeof d.form.main === "string" && d.form.main ? "sélectionnée" : "à sélectionner"}. Vidéos : à ajouter ultérieurement.</small>
          {d.missing.length > 0 && <div style={{ marginTop: ".5rem", color: "#92400e" }}><strong>À compléter :</strong><ul>{d.missing.map((m, j) => <li key={j}>{m}</li>)}</ul></div>}
        </article>)}
        {result.missingFields.length > 0 && <div style={{ marginTop: ".8rem" }}><strong>Informations manquantes ou à vérifier</strong><ul>{result.missingFields.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
        {result.questions.length > 0 && <p className="muted">Répondez aux questions puis relancez l'analyse avant de créer les brouillons, afin de ne pas enregistrer une interprétation incertaine.</p>}
        <button type="button" className="btn btn-primary" disabled={busy || result.questions.length > 0} onClick={createDrafts}>{busy ? "Création…" : `Créer ${result.dishes.length} brouillon(s)`}</button>
      </section>}
    </>}
  </div>;
}
