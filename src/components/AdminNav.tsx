"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Menu, X, LayoutDashboard, ClipboardList, Utensils, Tags, Package, Users, Truck, CreditCard, Images, BookOpen, Bell, Shield, Settings, Sparkles, ExternalLink, UserRound, LogOut } from "lucide-react";

const items = [
  ["/admin", "Dashboard", false, LayoutDashboard], ["/admin/commandes", "Commandes", false, ClipboardList], ["/admin/plats", "Restaurant", false, Utensils],
  ["/admin/categories", "Spécialités / catégories", false, Tags], ["/admin/produits", "Produits locaux", false, Package], ["/admin/clients", "Clients", false, Users],
  ["/admin/livraisons", "Livraisons", false, Truck], ["/admin/paiements", "Paiements", false, CreditCard], ["/admin/galerie", "Galerie", false, Images],
  ["/admin/guide", "Guide de commande", false, BookOpen], ["/admin/notifications", "Notifications", false, Bell], ["/admin/utilisateurs", "Utilisateurs & rôles", true, Shield], ["/admin/parametres", "Paramètres", true, Settings],
] as const;
export function AdminNav({ role, unread, aiEnabled = false }: { role: string; unread: number; aiEnabled?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  async function logout() { await fetch("/api/auth/logout", { method: "POST" }); router.replace("/"); router.refresh(); }
  return (
    <aside className="admin-sidebar">
      <div className="admin-nav-head"><div className="admin-brand"><span className="admin-brand-mark"><Shield size={19} /></span><span className="ab">Administration<small>Bon Goût du Grand Kloto</small></span></div><button type="button" className="admin-nav-toggle" aria-expanded={open} aria-controls="admin-navigation" onClick={() => setOpen((v) => !v)}>{open ? <X size={19} /> : <Menu size={19} />}<span>{open ? "Fermer" : "Menu"}</span></button></div>
      <nav id="admin-navigation" className={`nav-a ${open ? "open" : ""}`} aria-label="Navigation administration" onClick={() => setOpen(false)}>
        <div className="admin-nav-label">GESTION</div>
        {items.filter(([, , a]) => !a || role === "admin").map(([h, l, , Icon]) => (
          <Link key={h} href={h} prefetch className={path === h ? "on" : ""}><Icon size={18} /><span>{l}{h === "/admin/notifications" && unread > 0 ? ` (${unread})` : ""}</span>{path === h && <i aria-hidden="true" />}</Link>
        ))}
        {(aiEnabled || role === "admin") && <>
          <Link href="/admin/assistant-ia" prefetch className={path === "/admin/assistant-ia" ? "on" : ""}><Sparkles size={18} /><span>Assistant IA</span>{path === "/admin/assistant-ia" && <i aria-hidden="true" />}</Link>
          {role === "admin" && <Link href="/admin/assistant-ia/parametres" prefetch className={`admin-nav-sub ${path === "/admin/assistant-ia/parametres" ? "on" : ""}`}><Settings size={16} /><span>Paramètres IA</span>{path === "/admin/assistant-ia/parametres" && <i aria-hidden="true" />}</Link>}
        </>}
        <div className="admin-nav-label admin-nav-label-secondary">RACCOURCIS</div>
        <Link href="/" prefetch className="admin-nav-utility"><ExternalLink size={17} /><span>Voir le site</span></Link>
        <Link href="/mon-compte" prefetch className="admin-nav-utility"><UserRound size={17} /><span>Mon espace client</span></Link>
        <a href="#" className="admin-nav-utility" onClick={(e) => { e.preventDefault(); logout(); }}><LogOut size={17} /><span>Déconnexion</span></a>
      </nav>
    </aside>
  );
}
