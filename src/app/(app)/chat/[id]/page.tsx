import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatApp } from "@/components/chat/ChatApp";
import { getCurrentUser, requirePageUser } from "@/lib/auth/current";
import { prisma } from "@/lib/db";
import { chatPageData } from "@/lib/chat/page-data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const row = user
    ? await prisma.conversation.findFirst({
        where: { id, userId: user.id },
        select: { title: true },
      })
    : null;
  return { title: row?.title ?? "Chat" };
}

export default async function ConversationPage({ params }: Props) {
  const { id } = await params;
  const user = await requirePageUser(`/chat/${id}`);
  const data = await chatPageData(user, { conversationId: id });
  if (!data) notFound();
  return <ChatApp key={id} {...data} />;
}
