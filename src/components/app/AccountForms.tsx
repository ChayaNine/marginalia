"use client";

// The interactive parts of the account page.

import { Download, Laptop, LogOut, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, messageOf, patchJson, postJson } from "@/lib/api-client";
import { formatRelative } from "@/lib/format";
import { Button, ErrorBox, Notice } from "../ui";

const input =
  "mt-1.5 w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10";

export function ProfileForm({ name: initial }: { name: string }) {
  const router = useRouter();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
          await patchJson("/api/auth/me", { name });
          setMessage({ ok: true, text: "Saved." });
          router.refresh();
        } catch (err) {
          setMessage({ ok: false, text: messageOf(err) });
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="block text-sm font-semibold text-ink">
        Name
        <input
          className={input}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
        />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <Button
          type="submit"
          size="sm"
          variant="dark"
          loading={busy}
          disabled={!name.trim() || name.trim() === initial}
        >
          Save
        </Button>
        {message && (
          <span className={message.ok ? "text-sm text-ok" : "text-sm text-bad"}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
}

export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
          await postJson("/api/auth/password", { currentPassword: current, newPassword: next });
          setMessage({ ok: true, text: "Password changed. Other devices were signed out." });
          setCurrent("");
          setNext("");
        } catch (err) {
          setMessage({ ok: false, text: messageOf(err) });
        } finally {
          setBusy(false);
        }
      }}
      className="space-y-3"
    >
      <label className="block text-sm font-semibold text-ink">
        Current password
        <input
          className={input}
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
        />
      </label>
      <label className="block text-sm font-semibold text-ink">
        New password
        <input
          className={input}
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          placeholder="At least 8 characters"
        />
      </label>
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          size="sm"
          variant="dark"
          loading={busy}
          disabled={!current || next.length < 8}
        >
          Change password
        </Button>
        {message && (
          <span className={message.ok ? "text-sm text-ok" : "text-sm text-bad"}>
            {message.text}
          </span>
        )}
      </div>
    </form>
  );
}

type SessionRow = {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
};

function deviceName(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Mac OS X/.test(ua)
      ? "macOS"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

export function SessionsCard() {
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const load = () =>
    api<{ sessions: SessionRow[] }>("/api/auth/sessions")
      .then((r) => setSessions(r.sessions))
      .catch(() => setSessions([]));
  useEffect(() => {
    void load();
  }, []);
  const others = sessions?.filter((s) => !s.current).length ?? 0;
  return (
    <div>
      <ul className="divide-y divide-line">
        {(sessions ?? []).map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-2.5">
            <Laptop aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-faint" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">
                {deviceName(s.userAgent)}{" "}
                {s.current && (
                  <span className="ml-1 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok">
                    This device
                  </span>
                )}
              </p>
              <p className="text-[12px] text-ink-faint">
                Signed in {formatRelative(s.createdAt)} · active {formatRelative(s.lastSeenAt)}
              </p>
            </div>
          </li>
        ))}
        {sessions === null && <li className="py-3 text-sm text-ink-faint">Loading…</li>}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <Button
          size="sm"
          variant="secondary"
          disabled={others === 0}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api<{ signedOut: number }>("/api/auth/sessions", {
                method: "DELETE",
              });
              setNote(
                `Signed out ${r.signedOut} other ${r.signedOut === 1 ? "device" : "devices"}.`,
              );
              await load();
            } finally {
              setBusy(false);
            }
          }}
        >
          <LogOut aria-hidden="true" className="h-3.5 w-3.5" /> Sign out other devices
        </Button>
        {note && <span className="text-sm text-ok">{note}</span>}
      </div>
    </div>
  );
}

export function DataControls({ isGuest }: { isGuest: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink">Export your data</p>
          <p className="text-[13px] text-ink-muted">
            Documents’ text, questionnaires, chats and usage as one JSON file.
          </p>
        </div>
        <a
          href="/api/account/export"
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold text-ink ring-1 ring-inset ring-line-strong hover:bg-muted"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5" /> Download
        </a>
      </div>
      <div className="rounded-2xl border border-bad/20 bg-bad-soft/40 p-4">
        <p className="text-sm font-semibold text-bad">Delete account</p>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Removes your account, documents, chats, questionnaires and usage history. This can’t be
          undone.
        </p>
        {!confirming ? (
          <Button
            size="sm"
            variant="danger"
            className="mt-3 ring-1 ring-bad/30"
            onClick={() => setConfirming(true)}
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" /> Delete my account
          </Button>
        ) : (
          <form
            className="mt-3 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await api("/api/auth/me", {
                  method: "DELETE",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(isGuest ? {} : { password }),
                });
                window.location.href = "/";
              } catch (err) {
                setError(messageOf(err));
                setBusy(false);
              }
            }}
          >
            {!isGuest && (
              <label className="block text-sm font-semibold text-ink">
                Confirm with your password
                <input
                  className={input}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </label>
            )}
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                variant="danger"
                className="bg-bad text-white hover:bg-bad/90"
                loading={busy}
                disabled={!isGuest && !password}
              >
                Permanently delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
      {isGuest && (
        <Notice tone="info">Guest workspaces are deleted automatically after 7 days.</Notice>
      )}
    </div>
  );
}
