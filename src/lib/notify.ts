import { after } from "next/server";
import { getDb } from "./db";
import { sendPush } from "./push";
import { purgeOldNotifications } from "./purge";

type NotificationInput = {
  audience: "admin" | "user";
  userId?: string | null;
  title: string;
  message: string;
  orderId?: string;
  type?: string;
  image?: string | null;
};

async function deliverPush(n: NotificationInput) {
  try {
    if (n.audience === "user" && n.userId) {
      await sendPush({ externalIds: [n.userId], title: n.title, message: n.message, image: n.image, path: n.orderId ? `/commande/${n.orderId}` : "/mon-compte" });
      return;
    }
    if (n.audience === "admin") {
      const db = await getDb();
      const staff = await db.collection("users").find(
        { role: { $in: ["admin", "staff"] }, active: { $ne: false } },
        { projection: { _id: 1 } },
      ).toArray();
      const path = n.type === "payment" ? "/admin/paiements" : n.type === "user" ? "/admin/utilisateurs" : n.type === "stock" ? "/admin/produits" : "/admin/commandes";
      if (!staff.length) {
        console.warn("[Notifications] Aucun compte admin/employé actif pour recevoir le push.");
        return;
      }
      await sendPush({ externalIds: staff.map((u) => u._id.toString()), title: n.title, message: n.message, image: n.image, path });
    }
  } catch (error) {
    console.error("[Notifications] Distribution push impossible:", error);
  }
}

/** Enregistre d'abord la notification in-app, puis distribue le push après la réponse pour ne pas ralentir l'action principale. */
export async function notify(n: NotificationInput) {
  try {
    const db = await getDb();
    await db.collection("notifications").insertOne({
      audience: n.audience,
      userId: n.userId || null,
      title: n.title,
      message: n.message,
      orderId: n.orderId || null,
      type: n.type || "info",
      image: n.image || null,
      read: false,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    // L'échec de l'enregistrement in-app ne doit pas empêcher la tentative push.
    console.error("[Notifications] Enregistrement in-app impossible:", error);
  }

  // Le nettoyage est indépendant : une panne de purge ne doit jamais empêcher une notification.
  void purgeOldNotifications().catch((error) => console.warn("[Notifications] Nettoyage différé impossible:", error));

  try {
    after(async () => { await deliverPush(n); });
  } catch (error) {
    // Repli pour un contexte qui n'expose pas after() (ex. appel hors route HTTP).
    console.warn("[Notifications] Envoi immédiat de secours:", error);
    await deliverPush(n);
  }
}
