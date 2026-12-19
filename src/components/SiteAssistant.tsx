"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Bot, ImagePlus, Mic, MicOff, Send, X, Search } from "lucide-react";

type ImageData = { mimeType: "image/jpeg" | "image/png" | "image/webp"; data: string; preview: string; name: string };
type Citation = { title: string; url: string };
type Message = { role: "user" | "assistant"; content: string; images?: ImageData[]; imageSearchWidget?: string; citations?: Citation[] };
type SpeechLike = { lang: string; interimResults: boolean; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

export function SiteAssistant({ fullPage = false }: { fullPage?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(fullPage);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [images, setImages] = useState<ImageData[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const speechRef = useRef<SpeechLike | null>(null);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy, open]);
  useEffect(() => () => speechRef.current?.stop(), []);

  function voice() {
    if (listening) { speechRef.current?.stop(); return; }
    const w = window as Window & { SpeechRecognition?: new () => SpeechLike; webkitSpeechRecognition?: new () => SpeechLike };
    const Speech = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Speech) { setError("La dictée vocale n'est pas disponible dans ce navigateur. Vous pouvez écrire votre question."); return; }
    const rec = new Speech(); rec.lang = "fr-FR"; rec.interimResults = false;
    rec.onresult = (e) => { const value = Array.from(e.results).map((r) => r[0]?.transcript || "").join(" ").trim(); if (value) setInput((v) => `${v}${v ? " " : ""}${value}`); };
    rec.onerror = () => { setError("La dictée n'a pas fonctionné. Réessayez."); setListening(false); };
    rec.onend = () => { setListening(false); speechRef.current = null; };
    speechRef.current = rec; setError(""); setListening(true); try { rec.start(); } catch { setListening(false); setError("Impossible de démarrer le microphone."); }
  }

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const added: ImageData[] = [];
    for (const file of Array.from(files).slice(0, 2 - images.length)) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 1_200_000) { setError("Images JPG, PNG ou WebP de 1,2 Mo maximum chacune."); continue; }
      const dataUrl = await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || "")); reader.onerror = () => resolve(""); reader.readAsDataURL(file); });
      if (dataUrl) added.push({ mimeType: file.type as ImageData["mimeType"], data: dataUrl.split(",")[1] || "", preview: dataUrl, name: file.name });
    }
    setImages((old) => [...old, ...added].slice(0, 2)); if (fileRef.current) fileRef.current.value = "";
  }

  async function send(e: React.FormEvent) {
    e.preventDefault(); const content = input.trim() || (images.length ? "Peux-tu examiner cette image et me renseigner ?" : "");
    if ((!content && !images.length) || busy) return;
    const next = [...messages, { role: "user" as const, content, ...(images.length ? { images } : {}) }];
    setMessages(next); setInput(""); setImages([]); setBusy(true); setError("");
    try {
      const recent = next.slice(-12);
      const r = await fetch("/api/ai/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: recent.map((m, i) => ({ role: m.role, content: m.content, ...(i === recent.length - 1 && m.images?.length ? { images: m.images.map(({ mimeType, data }) => ({ mimeType, data })) } : {}) })) }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "L'assistant est momentanément indisponible.");
      setMessages((old) => [...old, { role: "assistant", content: String(d.reply || "Je n'ai pas de réponse pour le moment."), ...(d.imageSearchWidget ? { imageSearchWidget: String(d.imageSearchWidget) } : {}), ...(Array.isArray(d.citations) ? { citations: d.citations } : {}) }]);
    } catch (err) { setError(err instanceof Error ? err.message : "Connexion impossible. Réessayez."); }
    finally { setBusy(false); }
  }

  if (!fullPage && path === "/assistant") return null;
  const panel = <section className={fullPage ? "site-ai-page-panel" : "site-ai-panel"} aria-label="Assistant du restaurant">
    <header className="site-ai-head"><div><strong>Assistant Bon Goût</strong><small>Questions, menu et renseignements</small></div>{!fullPage && <button type="button" aria-label="Fermer l'assistant" onClick={() => { setOpen(false); setMessages([]); setImages([]); setInput(""); setError(""); }}><X size={19}/></button>}</header>
    <div className="site-ai-messages" ref={scrollRef} aria-live="polite">
      {!messages.length && <div className="site-ai-welcome"><Bot size={25}/><strong>Bonjour ! Comment puis-je vous aider ?</strong><p>Demandez les plats disponibles, leurs prix, les options ou comment commander.</p></div>}
      {messages.map((m, i) => <article key={i} className={`site-ai-msg ${m.role}`}><b>{m.role === "user" ? "Vous" : "Bon Goût IA"}</b><div>{m.content}</div>{m.images?.length ? <div className="site-ai-images">{m.images.map((im) => <img key={im.name} src={im.preview} alt={im.name}/>)}</div> : null}{m.imageSearchWidget ? <iframe title="Images issues de la recherche" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={m.imageSearchWidget} /> : null}{m.citations?.length ? <div className="site-ai-citations">{m.citations.map((c) => <a key={c.url} href={c.url} target="_blank" rel="noreferrer">{c.title}</a>)}</div> : null}</article>)}
      {busy && <p className="muted">Je prépare ma réponse…</p>}
    </div>
    {error && <div className="err" role="alert">{error}</div>}
    <form className="site-ai-compose" onSubmit={send}>
      {images.length > 0 && <div className="site-ai-images">{images.map((im) => <img key={im.name} src={im.preview} alt={im.name}/>)}</div>}
      <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} placeholder="Écrivez votre question…" aria-label="Votre question" />
      <div className="site-ai-actions"><button type="button" aria-label="Joindre une image" title="Joindre une image" disabled={busy || images.length >= 2} onClick={() => fileRef.current?.click()}><ImagePlus size={18}/></button><input ref={fileRef} hidden type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => void addFiles(e.target.files)}/><button type="button" aria-label={listening ? "Arrêter la dictée" : "Dicter une question"} title="Dicter" onClick={voice}>{listening ? <MicOff size={18}/> : <Mic size={18}/>}</button><button type="submit" disabled={busy || (!input.trim() && !images.length)} aria-label="Envoyer"><Send size={18}/></button></div>
      <small>Discussion temporaire : elle disparaît lorsque vous fermez l'assistant.</small>
    </form>
  </section>;
  if (fullPage) return <div className="container section"><h1>Assistant du restaurant</h1>{panel}</div>;
  return <div className="site-ai-float">{open ? panel : <button type="button" className="site-ai-launch" onClick={() => setOpen(true)} aria-label="Ouvrir l'assistant Bon Goût"><Bot size={24}/><span>Besoin d'aide ?</span></button>}</div>;
}
