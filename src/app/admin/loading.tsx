export default function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ padding: "1.2rem", display: "grid", gap: ".8rem" }}>
      <div style={{ height: 24, width: "38%", borderRadius: 10, background: "var(--sand)" }} />
      <div style={{ height: 12, width: "68%", borderRadius: 10, background: "var(--sand)" }} />
      <div style={{ height: 180, borderRadius: 16, background: "var(--sand)" }} />
      <span className="muted" style={{ fontSize: ".85rem" }}>Chargement de l’administration…</span>
    </div>
  );
}
