import { redirect } from "next/navigation";
import { SiteAssistant } from "@/components/SiteAssistant";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "Assistant du restaurant" };
export default async function AssistantPage() {
  const settings = await getSettings();
  if (!settings.ai.enabled || !settings.ai.customerEnabled) redirect("/");
  return <SiteAssistant fullPage />;
}
