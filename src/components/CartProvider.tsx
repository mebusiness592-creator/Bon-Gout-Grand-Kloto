"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Section } from "@/lib/types";

export type CartOption = { groupId: string; groupLabel: string; itemId: string; label: string; amount?: number; free?: boolean };
/** price = prix unitaire total (plat + accompagnements) ; baseUnit = montant choisi pour le plat lui-même (prix à fourchette uniquement). */
export type CartLine = { portionFormatId?: string; portionFormatName?: string; portionCount?: number; lineId: string; productId: string; variantLabel?: string; options?: CartOption[]; baseUnit?: number; composedDishId?: string; composedDishName?: string; composedDishDescription?: string; composedDishComponents?: string[]; name: string; price: number; image?: string; section: Section; quantity: number };
type Ctx = {
  lines: CartLine[]; count: number; subtotal: number; ready: boolean; setAuthenticated: (value: boolean) => void;
  add: (l: Omit<CartLine, "quantity" | "lineId">, qty?: number) => boolean;
  addMany: (items: Omit<CartLine, "quantity" | "lineId">[], qty?: number) => boolean;
  setQty: (lineId: string, qty: number) => void; remove: (lineId: string) => void; clear: () => void;
};
const CartContext = createContext<Ctx | null>(null);
const KEY = "bg_cart_v3";

export function CartProvider({ children, authenticated }: { children: React.ReactNode; authenticated: boolean }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(authenticated);
  useEffect(() => { setIsAuthenticated(authenticated); }, [authenticated]);
  useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) setLines(parsed); } } catch { /* panier vide */ }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* ignoré */ } }, [lines, ready]);

  const addMany = useCallback((items: Omit<CartLine, "quantity" | "lineId">[], qty = 1) => {
    if (!items.length) return false;
    let current = lines;
    if (!ready && typeof window !== "undefined") {
      try { const raw = localStorage.getItem(KEY); if (raw) { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) current = parsed as CartLine[]; } } catch { /* panier vide */ }
    }
    let next = [...current];
    for (const l of items) {
      const sig = (l.options || []).map((o) => `${o.groupId}.${o.itemId}.${o.amount ?? ""}`).sort().join("|");
      const lineId = l.portionFormatId ? `${l.productId}:${sig}:${l.baseUnit ?? ""}:${l.composedDishId ?? ""}:${l.portionFormatId}:${l.portionCount ?? 1}` : `${l.productId}:${sig}:${l.baseUnit ?? ""}:${l.composedDishId ?? ""}`;
      const found = next.find((x) => x.lineId === lineId);
      next = found
        ? next.map((x) => x.lineId === lineId ? { ...x, quantity: Math.min(30, x.quantity + qty) } : x)
        : [...next, { ...l, lineId, quantity: Math.min(30, qty) }];
    }
    setLines(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* panier conservé en mémoire si le stockage est indisponible */ }
    if (!isAuthenticated && typeof window !== "undefined") {
      const nextPath = `${window.location.pathname}${window.location.search}`;
      window.location.assign(`/connexion?next=${encodeURIComponent(nextPath)}`);
      return false;
    }
    return true;
  }, [isAuthenticated, lines, ready]);
  const add = useCallback((l: Omit<CartLine, "quantity" | "lineId">, qty = 1) => addMany([l], qty), [addMany]);
  const setQty = useCallback((id: string, qty: number) => setLines((p) => qty <= 0 ? p.filter((x) => x.lineId !== id) : p.map((x) => x.lineId === id ? { ...x, quantity: Math.min(30, qty) } : x)), []);
  const remove = useCallback((id: string) => setLines((p) => p.filter((x) => x.lineId !== id)), []);
  const clear = useCallback(() => setLines([]), []);
  const value = useMemo<Ctx>(() => ({
    lines, ready, add, addMany, setQty, remove, clear, setAuthenticated: setIsAuthenticated,
    count: lines.reduce((s, x) => s + x.quantity, 0),
    subtotal: lines.reduce((s, x) => s + x.quantity * x.price, 0),
  }), [lines, ready, add, addMany, setQty, remove, clear]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() {
  const c = useContext(CartContext);
  if (!c) throw new Error("useCart doit être utilisé dans CartProvider");
  return c;
}
