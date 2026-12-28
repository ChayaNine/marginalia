"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { messageOf, postJson } from "@/lib/api-client";
import { safeNext } from "@/lib/safe-next";
import { Button, ErrorBox } from "../ui";
import { DemoButton } from "./DemoButton";

const input =
  "mt-1.5 w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink outline-none transition placeholder:text-ink-faint focus:border-brand focus:ring-4 focus:ring-brand/10";

export function AuthForm({
  mode,
  next,
  fromGuest = false,
}: {
  mode: "login" | "signup";
  next?: string;
  fromGuest?: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await postJson(
        signup ? "/api/auth/signup" : "/api/auth/login",
        signup ? { name, email, password } : { email, password },
      );
      window.location.href = safeNext(next);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="rounded-3xl border border-line bg-surface p-6 shadow-float sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">
          {signup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          {signup
            ? fromGuest
              ? "Everything from your demo workspace comes with you."
              : "Free forever plan. No card needed."
            : "Sign in to your chats and documents."}
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          {signup && (
            <label className="block text-sm font-semibold text-ink">
              Name
              <input
                className={input}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
                maxLength={80}
                placeholder="Ada Lovelace"
              />
            </label>
          )}
          <label className="block text-sm font-semibold text-ink">
            Email
            <input
              className={input}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              placeholder="you@company.com"
            />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Password
            <span className="relative block">
              <input
                className={`${input} pr-11`}
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={signup ? "new-password" : "current-password"}
                required
                minLength={signup ? 8 : 1}
                placeholder={signup ? "At least 8 characters" : "Your password"}
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                className="absolute top-1/2 right-2 mt-0.5 -translate-y-1/2 rounded-lg p-1.5 text-ink-faint hover:text-ink"
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </span>
          </label>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
            {signup ? "Create account" : "Sign in"}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-ink-muted">
          {signup ? "Already have an account? " : "New here? "}
          <Link
            href={`${signup ? "/login" : "/signup"}${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="font-semibold text-brand hover:underline"
          >
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </div>
      {!fromGuest && (
        <div className="mt-6 text-center">
          <p className="text-[13px] text-ink-faint">Just looking?</p>
          <DemoButton variant="secondary" size="md" className="mt-2">
            Try the demo with sample documents
          </DemoButton>
        </div>
      )}
    </div>
  );
}
