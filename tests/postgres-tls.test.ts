import { X509Certificate } from "node:crypto";
import { describe, it, expect } from "vitest";
import { postgresTlsOptions, SUPABASE_CA } from "@/lib/postgres-tls";

describe("Supabase PostgreSQL TLS", () => {
  it("pins the verified official Supabase root certificate", () => {
    const cert = new X509Certificate(SUPABASE_CA);
    expect(cert.fingerprint256).toBe("80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
    expect(cert.ca).toBe(true);
  });
  it("enforces certificate and hostname validation on managed pooler connections", () => {
    const cfg = postgresTlsOptions("postgresql://app.ref:local-test-only@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=verify-full");
    expect(cfg.ssl).toEqual({ ca: SUPABASE_CA, rejectUnauthorized: true });
    expect(new URL(cfg.connectionString).searchParams.has("sslmode")).toBe(false);
    expect(new URL(cfg.connectionString).port).toBe("6543");
  });
  it("does not change self-managed PostgreSQL settings or trust lookalike domains", () => {
    for (const url of ["postgresql://postgres:local-test-only@127.0.0.1:5432/postgres", "postgresql://x:y@supabase.com.example.org/postgres?sslmode=verify-full"]) {
      expect(postgresTlsOptions(url)).toEqual({connectionString: url});
    }
  });
});
