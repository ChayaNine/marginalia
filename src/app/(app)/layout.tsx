// Everything behind sign-in. The app bar stays put; below it, the chat fills the
// remaining height and other pages scroll in a centred column (AppPage).

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppNav } from "@/components/app/AppNav";
import { getCurrentUser } from "@/lib/auth/current";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="flex h-dvh flex-col">
      <AppNav user={user} />
      {user.isGuest && (
        <div className="flex items-center justify-center gap-2 border-b border-brand/10 bg-brand-soft px-4 py-2 text-center text-[13px] text-ink">
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand" />
          <span>
            You’re in a demo workspace with sample documents. It’s kept for 7 days.{" "}
            <Link
              href="/signup"
              className="font-semibold text-brand underline-offset-2 hover:underline"
            >
              Create a free account
            </Link>{" "}
            to keep your work.
          </span>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" id="app-scroll">
        {children}
      </div>
    </div>
  );
}
