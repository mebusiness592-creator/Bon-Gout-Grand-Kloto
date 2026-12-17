"use client";
import { useRef, useState } from "react";
import { Upload } from "lucide-react";

const IMG = ["image/jpeg", "image/png", "image/webp"];
const VID = ["video/mp4", "video/webm", "video/quicktime"];
const CHUNK_SIZE = 6 * 1024 * 1024;
const MAX_VIDEO_SIZE = 500 * 1024 * 1024;

type UploadResult = { secure_url?: string; done?: boolean; error?: { message?: string } };
type Signature = { cloudName: string; apiKey: string; timestamp: number; folder: string; allowed_formats: string; transformation?: string; signature: string };

function xhrRequest(url: string, fd: FormData, onP: (n: number) => void, headers?: Record<string, string>): Promise<UploadResult> {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    Object.entries(headers || {}).forEach(([key, value]) => x.setRequestHeader(key, value));
    x.upload.onprogress = (e) => { if (e.lengthComputable) onP(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => {
      let d: UploadResult;
      try { d = JSON.parse(x.responseText); }
      catch { rej(new Error("Réponse invalide de Cloudinary.")); return; }
      if (x.status >= 200 && x.status < 300) res(d);
      else rej(new Error(d.error?.message || "Échec de l'envoi vers Cloudinary."));
    };
    x.onerror = () => rej(new Error("Connexion perdue pendant l'envoi."));
    x.onabort = () => rej(new Error("Envoi interrompu."));
    x.send(fd);
  });
}

function appendSignature(fd: FormData, sig: Signature) {
  fd.append("api_key", sig.apiKey);
  fd.append("timestamp", String(sig.timestamp));
  fd.append("signature", sig.signature);
  fd.append("folder", sig.folder);
  fd.append("allowed_formats", sig.allowed_formats);
  if (sig.transformation) fd.append("transformation", sig.transformation);
}

/** Compression légère dans le navigateur : mêmes dimensions, aucun recadrage. */
async function compressImage(file: File): Promise<File> {
  if (file.size < 180 * 1024 || typeof createImageBitmap === "undefined") return file;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.92));
    if (!blob || blob.size >= file.size * 0.97) return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([blob], `${base}.webp`, { type: "image/webp", lastModified: file.lastModified });
  } catch {
    // Si le navigateur ne peut pas décoder l'image, on conserve l'original.
    return file;
  } finally {
    bitmap?.close();
  }
}

function makeForm(file: Blob, sig: Signature, name: string) {
  const fd = new FormData();
  fd.append("file", file, name);
  appendSignature(fd, sig);
  return fd;
}

async function uploadChunked(file: File, sig: Signature, onP: (n: number) => void, resourceUrl: string): Promise<UploadResult> {
  const uploadId = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let start = 0;
  let result: UploadResult = {};
  while (start < file.size) {
    const endExclusive = Math.min(start + CHUNK_SIZE, file.size);
    const end = endExclusive - 1;
    const chunk = file.slice(start, endExclusive);
    let attempt = 0;
    while (true) {
      try {
        result = await xhrRequest(
          resourceUrl,
          makeForm(chunk, sig, file.name),
          (partPct) => onP(Math.min(99, Math.round(((start + (chunk.size * partPct / 100)) / file.size) * 100))),
          { "X-Unique-Upload-Id": uploadId, "Content-Range": `bytes ${start}-${end}/${file.size}` },
        );
        break;
      } catch (error) {
        if (attempt >= 2) throw error;
        attempt += 1;
        await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
      }
    }
    start = endExclusive;
  }
  onP(100);
  return result;
}

/** Envoi direct navigateur → Cloudinary avec signature serveur. Les gros médias vidéo sont envoyés par blocs. */
export function ImageUploader({ value, onChange, max = 6, video = false, videoOnly = false, onUploaded, signUrl = "/api/admin/upload" }: { value: string[]; onChange: (v: string[]) => void; max?: number; video?: boolean; videoOnly?: boolean; signUrl?: string; onUploaded?: (r: { url: string; kind: "image" | "video" }) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [err, setErr] = useState("");
  const [dragging, setDragging] = useState(false);
  const allowVideo = video || videoOnly;

  async function upload(file: File, onProgress: (n: number) => void): Promise<{ url: string; kind: "image" | "video" }> {
    const kind: "image" | "video" = VID.includes(file.type) ? "video" : "image";
    if (videoOnly && kind !== "video") throw new Error("Formats vidéo acceptés : MP4, WebM, MOV.");
    if (kind === "image" && !IMG.includes(file.type)) throw new Error("Formats acceptés : JPG, PNG, WEBP" + (allowVideo ? ", MP4, WebM, MOV." : "."));
    if (kind === "video" && !allowVideo) throw new Error("Les vidéos ne sont pas acceptées ici.");
    if (kind === "image" && file.size > 10 * 1024 * 1024) throw new Error("Image limitée à 10 Mo.");
    if (kind === "video" && file.size > MAX_VIDEO_SIZE) throw new Error("Vidéo limitée à 500 Mo. La limite réelle peut aussi dépendre de votre forfait Cloudinary.");

    const sr = await fetch(signUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) });
    const sig = await sr.json() as Signature & { error?: string };
    if (!sr.ok) throw new Error(sig.error || "Signature refusée.");
    const resourceUrl = `https://api.cloudinary.com/v1_1/${sig.cloudName}/${kind}/upload`;
    let finalFile = file;
    if (kind === "image") finalFile = await compressImage(file);

    let result: UploadResult;
    if (kind === "video" && finalFile.size > 20 * 1024 * 1024) {
      result = await uploadChunked(finalFile, sig, onProgress, resourceUrl);
    } else {
      result = await xhrRequest(resourceUrl, makeForm(finalFile, sig, finalFile.name), onProgress);
    }
    if (!result.secure_url) throw new Error("Cloudinary n'a pas confirmé la fin de l'envoi.");
    return { url: result.secure_url, kind };
  }

  async function processFiles(files: File[]) {
    if (!files.length) return;
    const slots = max === 1 ? 1 : Math.max(0, max - value.length);
    if (slots === 0) { setErr(`Limite atteinte : ${max} fichier(s).`); return; }
    const selected = files.slice(0, slots);
    const errors: string[] = [];
    if (files.length > slots) errors.push(`${files.length - slots} fichier(s) ignoré(s) : limite de ${max} atteinte.`);
    setBusy(true); setErr("");
    let next = [...value];
    for (let i = 0; i < selected.length; i += 1) {
      const file = selected[i];
      setPct(0);
      setProgressLabel(`Envoi ${i + 1}/${selected.length} : ${file.name}`);
      try {
        const uploaded = await upload(file, setPct);
        next = max === 1 ? [uploaded.url] : [...next, uploaded.url];
        onChange(next);
        onUploaded?.(uploaded);
      } catch (error) {
        errors.push(`${file.name} : ${error instanceof Error ? error.message : "Erreur d'envoi."}`);
      }
    }
    setErr(errors.join(" "));
    setBusy(false); setPct(0); setProgressLabel("");
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    await processFiles(files);
  }

  async function processDroppedUrl(url: string) {
    const cleaned = url.trim();
    if (!/^https:\/\//i.test(cleaned)) { setErr("Déposez une image HTTPS ou enregistrez-la sur votre ordinateur avant de l'importer."); return; }
    try {
      setBusy(true); setErr("Récupération de l'image depuis Internet…");
      const response = await fetch(cleaned, { mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error("Le site source refuse le téléchargement.");
      const blob = await response.blob();
      if (!blob.type.startsWith("image/")) throw new Error("L'adresse ne correspond pas à une image.");
      const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      const file = new File([blob], `image-importee.${ext}`, { type: blob.type });
      setErr(""); setBusy(false);
      await processFiles([file]);
    } catch {
      setBusy(false);
      setErr("Impossible de récupérer cette image depuis ce site (protection CORS, accès privé ou téléchargement bloqué). Enregistrez l'image sur votre ordinateur, puis déposez le fichier ici.");
    }
  }
  function drop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault(); setDragging(false);
    if (busy) return;
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length) { void processFiles(files); return; }
    const raw = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    const fromText = raw.split("\n").map((x) => x.trim()).find((x) => /^https:\/\//i.test(x) && !x.startsWith("#"));
    const html = e.dataTransfer.getData("text/html");
    const fromHtml = html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
    const url = fromText || fromHtml;
    if (url) void processDroppedUrl(url);
    else setErr("Aucun fichier image détecté. Essayez de déposer directement l'image ou enregistrez-la sur votre ordinateur.");
  }

  const label = videoOnly ? "Ajouter une vidéo" : max === 1 && value.length ? "Remplacer" : video ? "Ajouter photo / vidéo" : "Ajouter des photos";
  return (
    <div data-uploading={busy ? "true" : "false"} onDragEnter={(e) => { e.preventDefault(); if (!busy) setDragging(true); }} onDragOver={(e) => { e.preventDefault(); if (!busy) e.dataTransfer.dropEffect = "copy"; }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }} onDrop={drop}>
      <div className="uploads">
        {value.map((u) => (
          <div className="th" key={u}>
            {/\.(mp4|webm|mov)(\?|$)/i.test(u) ? <video src={u} /> : <img src={u} alt="Aperçu" />}
            <button type="button" aria-label="Supprimer" disabled={busy} onClick={() => onChange(value.filter((x) => x !== u))}>×</button>
          </div>
        ))}
      </div>
      {(max === 1 || value.length < max) && <div role="button" tabIndex={busy ? -1 : 0} onClick={() => !busy && ref.current?.click()} onKeyDown={(e) => { if (!busy && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); ref.current?.click(); } }} style={{ display: "inline-flex", alignItems: "center", gap: ".5rem", padding: ".65rem .8rem", marginTop: ".35rem", border: `1px dashed ${dragging ? "var(--green, #16834a)" : "var(--line)"}`, borderRadius: 12, background: dragging ? "#effaf2" : "#fffdf9", color: "var(--brown)", cursor: busy ? "wait" : "pointer", outline: "none" }}><Upload size={16} /> {busy ? `Envoi… ${pct}%` : dragging ? "Déposez le fichier ici" : `${label} — ou glissez-déposez ici`}</div>}
      {busy && <><small className="muted" style={{ display: "block", marginTop: ".35rem" }}>{progressLabel}</small><div className="bar"><i style={{ width: `${pct}%` }} /></div></>}
      <input ref={ref} type="file" hidden multiple={max > 1} accept={(videoOnly ? VID : video ? [...IMG, ...VID] : IMG).join(",")} onChange={pick} />
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}
