"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, ImagePlus, Mic, Send, X, Search, Copy, Pencil, RotateCcw, Volume2, Play, Square } from "lucide-react";
import { useDictation, useSpeechPlayback } from "@/lib/voice";

type ImageData = { mimeType: "image/jpeg" | "image/png" | "image/webp"; data: string; preview: string; name: string };
type Citation = { title: string; url: string };
type Message = { role: "user" | "assistant"; content: string; images?: ImageData[]; imageSearchWidget?: string; citations?: Citation[] };


function formatInline(value: string) {
  const token = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)|(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|https?:\/\/[^\s)]+)/g;
  const nodes: React.ReactNode[] = [];
  let last = 0;
  for (const match of value.matchAll(token)) {
    const at = match.index ?? 0;
    if (at > last) nodes.push(value.slice(last, at));
    if (match[2]) nodes.push(<img key={at} src={match[2]} alt={match[1] || "Image proposée"} style={{ display: "block", maxWidth: "100%", maxHeight: 240, objectFit: "contain", borderRadius: 9, margin: ".4rem 0" }} />);
    else {
      const part = match[3] || "";
      if (part.startsWith("**") && part.endsWith("**")) nodes.push(<strong key={at}>{part.slice(2, -2)}</strong>);
      else if (part.startsWith("*") && part.endsWith("*")) nodes.push(<em key={at}>{part.slice(1, -1)}</em>);
      else if (part.startsWith("`") && part.endsWith("`")) nodes.push(<code key={at}>{part.slice(1, -1)}</code>);
      else if (/^https?:\/\//.test(part)) nodes.push(<a key={at} href={part} target="_blank" rel="noreferrer">{part}</a>);
      else nodes.push(part);
    }
    last = at + match[0].length;
  }
  if (last < value.length) nodes.push(value.slice(last));
  return nodes;
}

function RichMessage({ value }: { value: string }) {
  const blocks: { kind: "p" | "h" | "ul" | "ol" | "table" | "code"; lines: string[] }[] = [];
  let inCode = false;
  for (const line of value.replace(/\r/g, "").split("\n")) {
    const text = line.trim();
    if (text.startsWith("```")) { inCode = !inCode; if (inCode) blocks.push({ kind: "code", lines: [] }); continue; }
    if (inCode) { const lastCode = blocks[blocks.length - 1]; if (lastCode?.kind === "code") lastCode.lines.push(line); continue; }
    if (!text) continue;
    if (text.startsWith("|") && text.endsWith("|")) {
      const last = blocks[blocks.length - 1];
      if (last?.kind === "table" || !/^\|?\s*:?-{2,}/.test(text)) {
        if (last?.kind === "table") last.lines.push(text); else blocks.push({ kind: "table", lines: [text] });
        continue;
      }
    }
    const heading = text.match(/^#{1,3}\s+(.+)$/);
    const bullet = text.match(/^[-*•]\s+(.+)$/);
    const number = text.match(/^\d+[.)]\s+(.+)$/);
    const kind = heading ? "h" : bullet ? "ul" : number ? "ol" : "p";
    const content = heading?.[1] || bullet?.[1] || number?.[1] || text;
    const previous = blocks[blocks.length - 1];
    if ((kind === "ul" || kind === "ol") && previous?.kind === kind) previous.lines.push(content);
    else blocks.push({ kind, lines: [content] });
  }
  return <div className="site-ai-rich">{blocks.map((block, index) => {
    if (block.kind === "h") return <h4 key={index}>{formatInline(block.lines[0])}</h4>;
    if (block.kind === "ul") return <ul key={index}>{block.lines.map((line, i) => <li key={i}>{formatInline(line)}</li>)}</ul>;
    if (block.kind === "ol") return <ol key={index}>{block.lines.map((line, i) => <li key={i}>{formatInline(line)}</li>)}</ol>;
    if (block.kind === "code") return <pre key={index}><code>{block.lines.join("\n")}</code></pre>;
    if (block.kind === "table") {
      const rows = block.lines.filter((line) => !/^\|\s*:?-{2,}/.test(line)).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
      return <div className="site-ai-table-wrap" key={index}><table><tbody>{rows.map((row, r) => <tr key={r}>{row.map((cell, c) => r === 0 ? <th key={c}>{formatInline(cell)}</th> : <td key={c}>{formatInline(cell)}</td>)}</tr>)}</tbody></table></div>;
    }
    return <p key={index}>{formatInline(block.lines[0])}</p>;
  })}</div>;
}

export function SiteAssistant({ fullPage = false }: { fullPage?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(fullPage);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [images, setImages] = useState<ImageData[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const [floatPosition, setFloatPosition] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);
  const draggedRef = useRef(false);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages, busy, open]);
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [error]);
  useEffect(() => { inputRef.current = input; }, [input]);
  const { listening, toggle: voice } = useDictation({ getText: () => inputRef.current, setText: setInput, onError: setError });
  const playback = useSpeechPlayback(setError);
  useEffect(() => {
    if (fullPage) return;
    const move = (event: PointerEvent) => {
      if (!dragRef.current) return;
      draggedRef.current = true;
      setFloatPosition({ x: Math.max(8, Math.min(window.innerWidth - 72, event.clientX - dragRef.current.dx)), y: Math.max(8, Math.min(window.innerHeight - 64, event.clientY - dragRef.current.dy)) });
    };
    const up = () => { dragRef.current = null; };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [fullPage]);

  function startDrag(event: React.PointerEvent<HTMLButtonElement>) {
    if (fullPage) return;
    const rect = event.currentTarget.getBoundingClientRect();
    draggedRef.current = false;
    dragRef.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
  }

  function copyText(value: string) { void navigator.clipboard?.writeText(value).catch(() => setError("Copie impossible dans ce navigateur.")); }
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

  async function sendMessage(content: string, baseMessages: Message[] = messages, messageImages: ImageData[] = images) {
    const clean = content.trim() || (messageImages.length ? "Peux-tu examiner cette image et me renseigner ?" : "");
    if ((!clean && !messageImages.length) || busy) return;
    const next = [...baseMessages, { role: "user" as const, content: clean, ...(messageImages.length ? { images: messageImages } : {}) }];
    setMessages(next); setInput(""); setImages([]); setBusy(true); setError("");
    try {
      const recent = next.slice(-12);
      const r = await fetch("/api/ai/discover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: recent.map((m, i) => ({ role: m.role, content: m.content, ...(i === recent.length - 1 && m.images?.length ? { images: m.images.map(({ mimeType, data }) => ({ mimeType, data })) } : {}) })) }) });
      const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "L'assistant est momentanément indisponible.");
      setMessages((old) => [...old, { role: "assistant", content: String(d.reply || "Je n'ai pas de réponse pour le moment."), ...(d.imageSearchWidget ? { imageSearchWidget: String(d.imageSearchWidget) } : {}), ...(Array.isArray(d.citations) ? { citations: d.citations } : {}) }]);
      if (d.action === "prepare_order" && typeof d.productId === "string" && d.section === "restaurant") router.push(`/menu/${encodeURIComponent(d.productId)}?ai_request=${encodeURIComponent(clean.slice(0, 1600))}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Connexion impossible. Réessayez."); }
    finally { setBusy(false); }
  }
  async function send(e: React.FormEvent) { e.preventDefault(); await sendMessage(input); }
  function editMessage(index: number) {
    const item = messages[index]; if (!item || item.role !== "user") return;
    setMessages((old) => old.slice(0, index)); setInput(item.content); setError("");
  }
  async function retryMessage(index: number) {
    const item = messages[index]; if (!item || item.role !== "user" || busy) return;
    await sendMessage(item.content, messages.slice(0, index), item.images || []);
  }

  if (!fullPage && path === "/assistant") return null;
  const panel = <section className={fullPage ? "site-ai-page-panel" : "site-ai-panel"} aria-label="Assistant du restaurant">
    <header className="site-ai-head"><div><strong>Assistant Bon Goût</strong><small>Questions, menu et renseignements</small></div>{!fullPage && <button type="button" aria-label="Fermer l'assistant" onClick={() => { setOpen(false); setMessages([]); setImages([]); setInput(""); setError(""); }}><X size={19}/></button>}</header>
    <div className="site-ai-messages" ref={scrollRef} aria-live="polite">
      {!messages.length && <div className="site-ai-welcome"><Bot size={25}/><strong>Bonjour ! Comment puis-je vous aider ?</strong><p>Demandez les plats disponibles, leurs prix, les options ou comment commander.</p></div>}
      {messages.map((m, i) => <article key={i} className={`site-ai-msg ${m.role}`}><b>{m.role === "user" ? "Vous" : "Bon Goût IA"}</b><RichMessage value={m.content} />{m.images?.length ? <div className="site-ai-images">{m.images.map((im) => <img key={im.name} src={im.preview} alt={im.name}/>)}</div> : null}{m.imageSearchWidget ? <iframe title="Images issues de la recherche" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={m.imageSearchWidget} /> : null}{m.citations?.length ? <div className="site-ai-citations">{m.citations.map((c) => <a key={c.url} href={c.url} target="_blank" rel="noreferrer">{c.title}</a>)}</div> : null}<div className="site-ai-message-tools"><button type="button" title="Copier" aria-label="Copier le message" onClick={() => copyText(m.content)}><Copy size={14}/></button>{m.role === "user" ? <><button type="button" title="Modifier" aria-label="Modifier le message" onClick={() => editMessage(i)}><Pencil size={14}/></button><button type="button" title="Réessayer" aria-label="Réessayer ce message" disabled={busy} onClick={() => void retryMessage(i)}><RotateCcw size={14}/></button></> : <><button type="button" title={playback.stateOf(`m${i}`) === "playing" ? "Mettre en pause" : playback.stateOf(`m${i}`) === "paused" ? "Reprendre la lecture" : "Écouter"} aria-label={playback.stateOf(`m${i}`) === "playing" ? "Mettre la lecture en pause" : playback.stateOf(`m${i}`) === "paused" ? "Reprendre la lecture" : "Lire la réponse à voix haute"} onClick={() => playback.toggle(`m${i}`, m.content)}>{playback.stateOf(`m${i}`) === "playing" ? <Square size={14} fill="#111" color="#111"/> : playback.stateOf(`m${i}`) === "paused" ? <Play size={14}/> : <Volume2 size={14}/>}</button>{playback.stateOf(`m${i}`) !== "idle" && <button type="button" title="Arrêter la lecture" aria-label="Arrêter complètement la lecture" onClick={playback.stop}><X size={14}/></button>}</>}</div></article>)}
      {busy && <p className="muted">Je prépare ma réponse…</p>}
    </div>
    {error && <div ref={errorRef} className="err" role="alert">{error}</div>}
    <form className="site-ai-compose" onSubmit={send}>
      {images.length > 0 && <div className="site-ai-images">{images.map((im) => <img key={im.name} src={im.preview} alt={im.name}/>)}</div>}
      <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} placeholder="Écrivez votre question…" aria-label="Votre question" />
      <div className="site-ai-actions"><button type="button" aria-label="Joindre une image" title="Joindre une image" disabled={busy || images.length >= 2} onClick={() => fileRef.current?.click()}><ImagePlus size={18}/></button><input ref={fileRef} hidden type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => void addFiles(e.target.files)}/><button type="button" className={listening ? "site-ai-listening" : ""} style={listening ? { background: "#2563eb", color: "#fff", borderColor: "#2563eb" } : undefined} aria-label={listening ? "Arrêter la dictée" : "Dicter une question"} aria-pressed={listening} title={listening ? "Arrêter la dictée" : "Dicter une question"} onClick={voice}>{listening ? <Square size={14} fill="currentColor"/> : <Mic size={18}/>}</button><button type="submit" disabled={busy || (!input.trim() && !images.length)} aria-label="Envoyer"><Send size={18}/></button></div>
      <small>Discussion temporaire : elle disparaît lorsque vous fermez l'assistant.</small>
    </form>
  </section>;
  if (fullPage) return <div className="container section"><h1>Assistant du restaurant</h1>{panel}</div>;
  return <div className="site-ai-float" style={floatPosition ? { left: floatPosition.x, top: floatPosition.y, right: "auto", bottom: "auto" } : undefined}>{open ? panel : <button type="button" className="site-ai-launch" onPointerDown={startDrag} onClick={() => { if (!draggedRef.current) setOpen(true); draggedRef.current = false; }} aria-label="Ouvrir l'assistant Bon Goût"><Bot size={24}/><span>Besoin d'aide ?</span></button>}</div>;
}
