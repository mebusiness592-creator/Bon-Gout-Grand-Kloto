"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBasket, User, Utensils, ShieldCheck, Menu, X } from "lucide-react";
import { useState } from "react";
import { useCart } from "./CartProvider";
import { Avatar } from "./Avatar";
import { NotificationBell, type Notif } from "./NotificationBell";

const links = [
  ["/", "Accueil"], ["/restaurant", "Restaurant"], ["/menu", "Menu"], ["/production-locale", "Produits locaux"],
  ["/produits", "Boutique locale"], ["/contact", "Contact"],
];
export function SiteHeader({ name, user, unread = 0, notes = [] }: { name: string; user: { name: string; role: string; avatar?: string } | null; unread?: number; notes?: Notif[] }) {
  const path = usePathname();
  const { count } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const staff = user && user.role !== "customer";
  return (
    <header className={`topbar ${menuOpen ? "menu-is-open" : ""}`} data-mobile-menu={menuOpen ? "open" : "closed"}>
      <div className="container in">
        <Link href="/" prefetch className="brand"><span className="logo"><Utensils size={20} /></span><span>{name.replace("DU GRAND KLOTO", "").trim()}<br /><small style={{ fontWeight: 600, color: "var(--flame)" }}>DU GRAND KLOTO</small></span></Link>
        <nav className="nav" aria-label="Navigation principale">
          {links.map(([h, l]) => <Link key={h} href={h} prefetch className={path === h ? "on" : ""}>{l}</Link>)}
        </nav>
        <div className="tools">
          <button type="button" className="iconbtn burger" aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
          {staff && <Link href="/admin" className="iconbtn" aria-label="Administration" title="Administration"><ShieldCheck size={20} /></Link>}
          {user && <NotificationBell items={notes} unread={unread} />}
          <Link href={user ? "/mon-compte" : "/connexion"} prefetch className="iconbtn profile-shortcut" aria-label="Mon compte" title={user ? user.name : "Se connecter"}>{user?.avatar ? <Avatar src={user.avatar} name={user.name} size={34} /> : <User size={20} />}</Link>
          <Link href="/panier" prefetch className="iconbtn desk" aria-label="Panier"><ShoppingBasket size={20} />{count > 0 && <span className="count">{count}</span>}</Link>
        </div>
      </div>
      {menuOpen && <nav className="drawer" aria-label="Menu mobile">
        <div className="drawer-heading"><span>Explorer le restaurant</span><button type="button" aria-label="Fermer le menu" onClick={() => setMenuOpen(false)}><X size={19} /></button></div>
        {links.map(([h, l]) => <Link key={h} href={h} prefetch className={path === h ? "on" : ""} onClick={() => setMenuOpen(false)}>{l}<span aria-hidden="true">›</span></Link>)}
        <div className="drawer-divider" />
        <Link href="/panier" prefetch onClick={() => setMenuOpen(false)}>Mon panier{count > 0 ? ` (${count})` : ""}<span aria-hidden="true">›</span></Link>
        <Link href={user ? "/mon-compte" : "/connexion"} prefetch onClick={() => setMenuOpen(false)}>{user ? "Mon compte" : "Se connecter"}<span aria-hidden="true">›</span></Link>
      </nav>}
    </header>
  );
}
