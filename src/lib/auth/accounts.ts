// Account operations: sign up, sign in, guest (demo) workspaces, upgrades from
// guest to member, password changes, data export and deletion.

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { AIProvider } from "@/lib/ai/provider";
import { prisma } from "@/lib/db";
import { extractQuestions, parseCsv } from "@/lib/csv";
import { ConflictError, UnauthorizedError, ValidationError } from "@/lib/errors";
import { ingestDocument } from "@/lib/rag/ingest";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  dummyPasswordHash,
  hashPassword,
  verifyPassword,
} from "./password";
import { sessionUserSelect, type SessionUser } from "./session";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address");

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, "That password is too long");

export const nameSchema = z.string().trim().min(1, "Enter your name").max(80);

export const signupSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

/**
 * Creates an account. When the request comes from a guest, the guest's
 * workspace becomes the new account (nothing they made is lost). Legacy
 * unowned rows are never granted to a public signup; a server administrator
 * must deliberately assign them after verifying their ownership.
 */
export async function signUp(
  input: z.infer<typeof signupSchema>,
  guestId?: string | null,
): Promise<SessionUser> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing)
    throw new ConflictError("An account with this email already exists. Sign in instead.");
  const passwordHash = await hashPassword(input.password);

  const user = guestId
    ? await prisma.user.update({
        where: { id: guestId },
        data: { email: input.email, name: input.name, passwordHash, isGuest: false },
        select: sessionUserSelect,
      })
    : await prisma.user.create({
        data: { email: input.email, name: input.name, passwordHash },
        select: sessionUserSelect,
      });

  return user;
}

export async function signIn(input: z.infer<typeof loginSchema>): Promise<SessionUser> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...sessionUserSelect, passwordHash: true },
  });
  // Always run one scrypt, so response time doesn't reveal whether the email exists.
  const ok = await verifyPassword(
    input.password,
    user?.passwordHash ?? (await dummyPasswordHash()),
  );
  if (!user || !ok) throw new UnauthorizedError("Email or password is incorrect.");
  const { passwordHash: _hash, ...rest } = user;
  return rest;
}

export async function changePassword(userId: string, current: string, next: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user || !(await verifyPassword(current, user.passwordHash))) {
    throw new ValidationError("Your current password is incorrect.");
  }
  passwordSchema.parse(next);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(next) },
  });
}

const SAMPLE_DIR = path.resolve(process.cwd(), "prisma/seed-data");
export const SAMPLE_SET_NAME = "Vendor security questionnaire (sample)";
export const GUEST_TTL_DAYS = 7;

/**
 * A throw-away account with a sample workspace: a fictional company's security
 * policy and a 17-question vendor security questionnaire, ready to chat with
 * and draft. Expired guests are cleaned up whenever a new one is created.
 */
export async function createGuest(provider: AIProvider): Promise<SessionUser> {
  await prisma.user.deleteMany({
    where: { isGuest: true, createdAt: { lt: new Date(Date.now() - GUEST_TTL_DAYS * 86_400_000) } },
  });
  const user = await prisma.user.create({
    data: { name: "Guest", isGuest: true },
    select: sessionUserSelect,
  });
  await seedSampleWorkspace(user.id, provider);
  return user;
}

export async function seedSampleWorkspace(userId: string, provider: AIProvider): Promise<void> {
  const policy = readFileSync(path.join(SAMPLE_DIR, "quillfield-security-policy.md"));
  await ingestDocument({
    userId,
    filename: "quillfield-security-policy.md",
    mimeType: "text/markdown",
    bytes: new Uint8Array(policy),
    provider,
  });
  const { rows } = parseCsv(
    readFileSync(path.join(SAMPLE_DIR, "vendor-security-questionnaire.csv"), "utf8"),
  );
  const { questions } = extractQuestions(rows);
  await prisma.questionSet.create({
    data: {
      userId,
      name: SAMPLE_SET_NAME,
      questions: { create: questions.map((text, index) => ({ index, text })) },
    },
  });
}

/** Everything a person has stored, as JSON (documents' text included, file bytes not). */
export async function exportUserData(userId: string) {
  const [user, documents, questionSets, conversations, usage] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true, plan: true, createdAt: true, subscriptionStatus: true },
    }),
    prisma.document.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        title: true,
        filename: true,
        sizeBytes: true,
        pageCount: true,
        createdAt: true,
        chunks: {
          orderBy: { index: "asc" },
          select: { index: true, heading: true, pageStart: true, pageEnd: true, content: true },
        },
      },
    }),
    prisma.questionSet.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        name: true,
        createdAt: true,
        questions: {
          orderBy: { index: "asc" },
          select: {
            text: true,
            answer: { select: { draft: true, finalText: true, status: true, confidence: true } },
          },
        },
      },
    }),
    prisma.conversation.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        title: true,
        createdAt: true,
        messages: {
          orderBy: { createdAt: "asc" },
          select: { role: true, content: true, createdAt: true },
        },
      },
    }),
    prisma.usageEvent.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: {
        kind: true,
        units: true,
        model: true,
        inputTokens: true,
        outputTokens: true,
        costUsd: true,
        createdAt: true,
      },
    }),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    user,
    documents,
    questionSets,
    conversations,
    usage,
  };
}

/** Deletes the account and, by cascade, everything it owns. */
export async function deleteAccount(userId: string): Promise<void> {
  await prisma.user.delete({ where: { id: userId } });
}
