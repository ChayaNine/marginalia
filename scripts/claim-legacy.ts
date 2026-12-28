// Run on the VPS only. Preview is the default; confirm ownership before --apply.
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { claimLegacyWorkspace } from "../src/lib/auth/legacy";

async function main() {
  const at = process.argv.indexOf("--user");
  const email = at >= 0 ? process.argv[at + 1] : undefined;
  if (!email || email.startsWith("--"))
    throw new Error("Usage: npm run claim:legacy -- --user owner@example.com [--apply]");
  const report = await claimLegacyWorkspace(email, process.argv.includes("--apply"));
  console.log(report);
  if (!report.applied)
    console.log(
      "Dry run only. Verify the selected account owns every legacy record before applying.",
    );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Legacy recovery failed.");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
