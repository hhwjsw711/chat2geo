import type { Message } from "ai";
import MainChatPage from "@/features/chat/components/chat";
import { getChatById, getMessagesByChatId } from "@/lib/database/chat/queries";
import { convertToUIMessages } from "@/features/chat/utils/general-utils";

export default async function Page(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { id } = params;

  let initialMessages: Message[] = [];
  try {
    const chat = await getChatById(id);
    if (chat) {
      const dbMessages = await getMessagesByChatId(id);
      if (Array.isArray(dbMessages) && dbMessages.length > 0) {
        initialMessages = convertToUIMessages(
          dbMessages as Parameters<typeof convertToUIMessages>[0]
        );
      }
    }
  } catch {
    // Gracefully fall back to client-side Zustand chat analysis session
    initialMessages = [];
  }

  return <MainChatPage chatId={id} initialMessages={initialMessages} />;
}
