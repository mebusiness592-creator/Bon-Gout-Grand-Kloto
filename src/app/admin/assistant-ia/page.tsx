import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/adminPage";
import { getSettings } from "@/lib/settings";
import { getAiStatus } from "@/lib/ai/gemini";
import { AssistantDishCreator } from "@/components/AssistantDishCreator";

export const metadata = { title: "Assistant IA" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireStaff();
  const settings = await getSettings();
  if (!settings.ai.enabled || !settings.ai.adminEnabled) redirect("/admin");
  const status = await getAiStatus(settings.ai.preferredModel).catch(() => ({ keyConfigured: Boolean(process.env.GEMINI_API_KEY), detectionError: "État indisponible.", models: [], lastUsedModel: "", callsToday: 0, adminCallsToday: 0, clientCallsToday: 0 }));
  return <AssistantDishCreator initialStatus={status} />;
}
