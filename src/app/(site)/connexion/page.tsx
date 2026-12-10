import { redirect } from "next/navigation";
import { LoginForm } from "@/components/AuthForms";
import { getCurrentUser } from "@/lib/auth";
export const metadata = { title: "Connexion" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, u] = await Promise.all([searchParams, getCurrentUser()]);
  const returnTo = next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : null;
  if (u) redirect(returnTo || (u.role === "customer" ? "/mon-compte" : "/admin"));
  return <div className="container section"><LoginForm /></div>;
}
