import type { Metadata } from "next";
import { ChatApp } from "@/components/chat/ChatApp";
import { requirePageUser } from "@/lib/auth/current";
import { chatPageData } from "@/lib/chat/page-data";

export const metadata: Metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ doc?: string }>;
}) {
  const { doc } = await searchParams;
  const user = await requirePageUser(doc ? `/chat?doc=${doc}` : "/chat");
  const data = await chatPageData(user, { preselectDocumentId: doc ?? null });
  return <ChatApp key="new" {...data!} />;
}
