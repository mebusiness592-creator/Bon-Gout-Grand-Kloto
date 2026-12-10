import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/AuthForms";
import { getCurrentUser } from "@/lib/auth";
export const metadata = { title: "Créer un compte" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [{ next }, user] = await Promise.all([searchParams, getCurrentUser()]);
  const returnTo = next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : null;
  if (user) redirect(returnTo || (user.role === "customer" ? "/mon-compte" : "/admin"));
  return <div className="container section"><RegisterForm /></div>;
}
