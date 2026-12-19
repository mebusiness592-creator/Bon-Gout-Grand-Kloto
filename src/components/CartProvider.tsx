
"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Section } from "@/lib/types";

export type CartOption = { groupId: string; groupLabel: string; itemId: string; label: string; role?: "variant" | "sauce" | "extra"; amount?: number; free?: boolean };
export type CartVariantPortionGroup = { variantId: string; variantLabel: string; basePrice: number; formats: { id: string; name: string; price: number }[] };
/** price = prix unitaire total (plat + accompagnements) ; baseUnit = montant choisi pour le plat lui-même (prix à fourchette uniquement). */
export type CartLine = { portionFormatId?: string; portionFormatName?: string; portionFormats?: { id: string; name: string; price: number }[]; variantPortionGroups?: CartVariantPortionGroup[]; portionExtraPrice?: number; lineId: string; productId: string; variantLabel?: string; options?: CartOption[]; baseUnit?: number; composedDishId?: string; composedDishName?: string; composedDishDescription?: string; composedDishComponents?: string[]; name: string; price: number; image?: string; section: Section; quantity: number };

type Ctx = {
  lines: CartLine[];
  count: number;
  subtotal: number;
  ready: boolean;
  setAuthenticated: (value: boolean) => void;
  add: (l: Omit<CartLine, "quantity" | "lineId">, qty?: number) => boolean;
  addMany: (items: Omit<CartLine, "quantity" | "lineId">[], qty?: number) => boolean;
  setQty: (lineId: string, qty: number) => void;
  remove: (lineId: string) => void;
  clear: () => void;
};

const CartContext = createContext<Ctx | null>(null);
const KEY = "bg_cart_v4";
const CART_RETURN_KEY = "bg_cart_return_path";

export function CartProvider({ children, authenticated }: { children: React.ReactNode; authenticated: boolean }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(authenticated);

  useEffect(() => {
    setIsAuthenticated(authenticated);
  }, [authenticated]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setLines(parsed);
      }
    } catch {
      /* panier vide */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) {
      try {
        localStorage.setItem(KEY, JSON.stringify(lines));
      } catch {
        /* ignoré */
      }
    }
  }, [lines, ready]);

  const addMany = useCallback((items: Omit<CartLine, "quantity" | "lineId">[], qty = 1) => {
    if (!items.length) return false;

    let current = lines;

    if (!ready && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) current = parsed as CartLine[];
        }
      } catch {
        /* panier vide */
      }
    }

    let next = [...current];

    for (const l of items) {
      const sig = (l.options || [])
        .map((o) => `${o.groupId}.${o.itemId}.${o.amount ?? ""}`)
        .sort()
        .join("|");

      // Pour les formats rattachés à des variantes, deux combinaisons différentes restent deux lignes distinctes.
      const variantFormatSig = (l.portionFormats || []).some((f) => f.name.includes(" — "))
        ? (l.portionFormats || []).map((f) => f.id).sort().join(",")
        : "";

      const lineId = `${l.productId}:${sig}:${l.baseUnit ?? ""}:${l.composedDishId ?? ""}:${(l.portionFormats?.length || l.portionFormatId) ? "portions" : "standard"}:${variantFormatSig}`;
      const found = next.find((x) => x.lineId === lineId);

      if (found) {
        next = next.map((x) => {
          if (x.lineId !== lineId) return x;

          const formats = [
            ...(x.portionFormats || (x.portionFormatId
              ? [{ id: x.portionFormatId, name: x.portionFormatName || "Portion", price: x.price }]
              : []))
          ];

          const previousCount = formats.length;

          for (const fmt of (l.portionFormats || [])) {
            if (!formats.some((f) => f.id === fmt.id)) formats.push(fmt);
          }

          const addedFormat = formats.length > previousCount;
          const extra = l.portionExtraPrice ?? x.portionExtraPrice ?? 0;

          const groups = (x.variantPortionGroups || []).map((g) => ({
            ...g,
            formats: [...g.formats]
          }));

          for (const incoming of (l.variantPortionGroups || [])) {
            const existing = groups.find((g) => g.variantId === incoming.variantId);

            if (!existing) {
              groups.push({ ...incoming, formats: [...incoming.formats] });
            } else {
              const merged = [...existing.formats];

              for (const fmt of incoming.formats) {
                if (!merged.some((f) => f.id === fmt.id)) merged.push(fmt);
              }

              existing.formats = merged;
            }
          }

          return {
            ...x,
            portionFormats: formats,
            variantPortionGroups: groups.length ? groups : undefined,
            portionFormatId: undefined,
            portionFormatName: undefined,
            portionExtraPrice: extra,
            price: formats.length
              ? formats.reduce((sum, f) => sum + f.price, 0)
                + extra * formats.length
                + groups.reduce((sum, g) => sum + g.basePrice, 0)
              : x.price,
            quantity: Math.min(30, addedFormat ? Math.max(x.quantity, qty) : x.quantity + qty)
          };
        });
      } else {
        next = [...next, { ...l, lineId, quantity: Math.min(30, qty) }];
      }
    }

    setLines(next);

    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* panier conservé en mémoire si le stockage est indisponible */
    }

    if (typeof window !== "undefined") {
      const currentPath =
        `${window.location.pathname}${window.location.search}${window.location.hash}`;

      // Pages de détail des plats et produits.
      const isDishPage = /^\/(?:menu|produits)\/.+/.test(window.location.pathname);

      if (isDishPage) {
        // Mémoriser la page exacte pour le bouton de retour du panier.
        try {
          sessionStorage.setItem(CART_RETURN_KEY, currentPath);
        } catch {
          /* retour facultatif si stockage indisponible */
        }

        if (!isAuthenticated) {
          window.location.assign(`/connexion?next=${encodeURIComponent("/panier")}`);
          return false;
        }

        // Le panier est sauvegardé avant la redirection.
        window.location.assign("/panier");
        return true;
      }

      if (!isAuthenticated) {
        window.location.assign(`/connexion?next=${encodeURIComponent(currentPath)}`);
        return false;
      }
    }

    return true;
  }, [isAuthenticated, lines, ready]);

  const add = useCallback(
    (l: Omit<CartLine, "quantity" | "lineId">, qty = 1) => addMany([l], qty),
    [addMany]
  );

  const setQty = useCallback((id: string, qty: number) => {
    setLines((p) =>
      qty <= 0
        ? p.filter((x) => x.lineId !== id)
        : p.map((x) => x.lineId === id ? { ...x, quantity: Math.min(30, qty) } : x)
    );
  }, []);

  const remove = useCallback(
    (id: string) => setLines((p) => p.filter((x) => x.lineId !== id)),
    []
  );

  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<Ctx>(() => ({
    lines,
    ready,
    add,
    addMany,
    setQty,
    remove,
    clear,
    setAuthenticated: setIsAuthenticated,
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
