// The old one-shot "Ask" page now lives in Chat. Keep links working.

import { redirect } from "next/navigation";

export default async function AskRedirect({
  searchParams,
}: {
  searchParams: Promise<{ doc?: string }>;
}) {
  const { doc } = await searchParams;
  redirect(doc ? `/chat?doc=${encodeURIComponent(doc)}` : "/chat");
}
