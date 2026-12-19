import { requireStaff } from "@/lib/adminPage";
import { getSettings } from "@/lib/settings";
import { getAiStatus } from "@/lib/ai/gemini";
import { AiSettingsForm } from "@/components/AiSettingsForm";

export const metadata = { title: "Paramètres IA" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireStaff(true);
  const settings = await getSettings();
  const status = await getAiStatus(settings.ai.preferredModel).catch(() => ({ keyConfigured: Boolean(process.env.GEMINI_API_KEY), detectionError: "État indisponible.", models: [], lastUsedModel: "", callsToday: 0, adminCallsToday: 0, clientCallsToday: 0 }));
  return <AiSettingsForm initial={settings.ai} initialStatus={status} />;
}
