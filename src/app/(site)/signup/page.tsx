import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/site/AuthForm";
import { getCurrentUser } from "@/lib/auth/current";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user && !user.isGuest) redirect(safeNext(next));
  return (
    <div className="pt-10 sm:pt-16">
      <AuthForm mode="signup" next={next} fromGuest={Boolean(user?.isGuest)} />
    </div>
  );
}
