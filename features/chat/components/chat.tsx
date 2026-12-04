import type { ChatAnalysisSession } from "@/stores/use-chat-analysis-store";
import ChatResponseBox from "./chat-response-box/chat-response-box";

interface MainChatPageProps {
  chatId: string;
  initialMessages: unknown[];
  initialSession?: ChatAnalysisSession | null;
  isExistingChatRoute?: boolean;
}

const MainChatPage = async ({
  chatId,
  initialMessages,
  initialSession,
  isExistingChatRoute,
}: MainChatPageProps) => {
  return (
    <ChatResponseBox
      chatId={chatId}
      initialMessages={initialMessages}
      initialSession={initialSession}
      isExistingChatRoute={isExistingChatRoute}
    />
  );
};

export default MainChatPage;
