"use client";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";

type Candidate = { url: string; thumb: string; title: string; source: string; credit: string; page: string };

/** Recherche de plusieurs photos de plat (Pexels, Pixabay, Wikimedia Commons). L'administrateur choisit ; rien n'est remplacé automatiquement. */
export function ImageFinder({ initialQuery, busy, onPick, onClose }: { initialQuery: string; busy: boolean; onPick: (url: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(initialQuery);
  const [items, setItems] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const seq = useRef(0);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    const query = q.trim(); if (query.length < 2 || loading) return;
    const my = ++seq.current;
    setLoading(true); setMsg(""); setNotes([]);
    try {
      const r = await fetch(`/api/admin/ai/image-search?q=${encodeURIComponent(query)}`);
      const d = await r.json().catch(() => ({}));
      if (my !== seq.current) return;
      if (!r.ok) { setItems([]); setMsg(d.error || "La recherche d'images a échoué."); return; }
      setItems(Array.isArray(d.images) ? d.images : []); setNotes(Array.isArray(d.notes) ? d.notes : []);
      if (!d.images?.length) setMsg("Aucune image trouvée. Essayez un autre mot-clé (par exemple en anglais), ou téléversez une photo depuis votre appareil.");
    } catch { if (my === seq.current) setMsg("Connexion impossible. Vérifiez votre réseau et réessayez."); }
    finally { if (my === seq.current) setLoading(false); }
  }
  useEffect(() => { if (initialQuery.trim().length > 1) void search(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Rechercher des images" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="box" style={{ width: "min(860px,100%)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: ".6rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Rechercher des images</h2>
          <button type="button" className="btn btn-light btn-sm" onClick={onClose} aria-label="Fermer"><X size={16} /></button>
        </div>
        <form onSubmit={search} style={{ display: "flex", gap: ".5rem", margin: ".8rem 0" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. fufu sauce arachide" aria-label="Mot-clé" maxLength={80} />
          <button className="btn btn-primary btn-sm" disabled={loading || q.trim().length < 2}><Search size={15} /> {loading ? "Recherche…" : "Rechercher"}</button>
        </form>
        {msg && <div className="err" role="alert">{msg}</div>}
        {notes.map((n, i) => <p key={i} className="muted" style={{ fontSize: ".8rem", margin: ".2rem 0" }}>{n}</p>)}
        {loading && <p className="muted">Recherche en cours…</p>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(160px,1fr))", gap: ".6rem" }}>
          {items.map((c) => (
            <div key={c.url} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: ".4rem", display: "grid", gap: ".3rem", alignContent: "start" }}>
              <img src={c.thumb} alt={c.title} loading="lazy" style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 8 }} />
              <small className="muted" style={{ overflowWrap: "anywhere" }}>{c.credit || c.source}</small>
              <button type="button" className="btn btn-light btn-sm" disabled={busy} onClick={() => onPick(c.url)}>{busy ? "Import…" : "Utiliser cette image"}</button>
            </div>))}
        </div>
        <p className="muted" style={{ fontSize: ".78rem", marginBottom: 0 }}>Vérifiez les droits de réutilisation avant de publier. L&apos;image choisie est copiée dans Cloudinary (dossier bon-gout-grand-kloto) ; l&apos;image principale actuelle n&apos;est jamais remplacée sans votre confirmation.</p>
      </div>
    </div>
  );
}
