import MainChatPage from "@/features/chat/components/chat";
import { createClient } from "@/utils/supabase/server";
import {
  getChatSession,
  hydrateUserStoreIfNeeded,
} from "@/lib/backend/store";
import type { ChatAnalysisSession } from "@/stores/use-chat-analysis-store";

export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { id } = params;

  let initialSession: ChatAnalysisSession | null = null;
  try {
    let userId: string | null = null;
    const isSupabaseConfigured = Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      userId = data?.user?.id ?? null;
    } else if (process.env.NODE_ENV !== "production") {
      userId = "dev-local-user";
    }

    if (userId) {
      await hydrateUserStoreIfNeeded(userId);
      const stored = getChatSession(userId, id);
      if (stored) {
        initialSession = {
          id: stored.id,
          title: stored.title,
          projectId: stored.projectId,
          projectName: stored.projectName,
          messages: stored.messages,
          layers: stored.layers,
          reports: stored.reports,
          roiName: stored.roiName,
          roiPolygon: stored.roiPolygon,
        };
      }
    }
  } catch {
    initialSession = null;
  }

  return (
    <MainChatPage
      chatId={id}
      initialMessages={[]}
      initialSession={initialSession}
      isExistingChatRoute
    />
  );
}
