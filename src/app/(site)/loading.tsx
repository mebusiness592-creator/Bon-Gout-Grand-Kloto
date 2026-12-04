export default function Loading() {
  return (
    <div className="container" role="status" aria-live="polite" style={{ minHeight: "45vh", display: "grid", placeItems: "center", padding: "2rem 1rem" }}>
      <div style={{ width: "min(100%, 520px)", display: "grid", gap: ".8rem" }}>
        <div style={{ height: 18, width: "42%", borderRadius: 10, background: "var(--sand)" }} />
        <div style={{ height: 12, width: "75%", borderRadius: 10, background: "var(--sand)" }} />
        <div style={{ height: 150, borderRadius: 16, background: "var(--sand)" }} />
        <span className="muted" style={{ textAlign: "center", fontSize: ".85rem" }}>Chargement de la page…</span>
      </div>
    </div>
  );
}
