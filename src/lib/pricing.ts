// Estimated model cost, for the usage page. Prices are USD per million tokens and
// change over time: check your provider's pricing page and override with
// MODEL_PRICES_JSON='{"model":{"input":0.15,"output":0.6}}' if needed.

type Price = { input: number; output: number };

const DEFAULT_PRICES: Record<string, Price> = {
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4o": { input: 2.5, output: 10 },
  "text-embedding-3-small": { input: 0.02, output: 0 },
  "text-embedding-3-large": { input: 0.13, output: 0 },
};

let parsed: Record<string, Price> | undefined;

function prices(): Record<string, Price> {
  if (parsed) return parsed;
  let extra: Record<string, Price> = {};
  try {
    extra = process.env.MODEL_PRICES_JSON
      ? (JSON.parse(process.env.MODEL_PRICES_JSON) as Record<string, Price>)
      : {};
  } catch {
    extra = {};
  }
  parsed = { ...DEFAULT_PRICES, ...extra };
  return parsed;
}

/** Estimated cost in USD; 0 for unknown or local models. */
export function estimateCostUsd(
  model: string | null | undefined,
  inputTokens: number,
  outputTokens: number,
): number {
  if (!model) return 0;
  const p = prices()[model] ?? prices()[model.replace(/-\d{4}-\d{2}-\d{2}$/, "")];
  if (!p) return 0;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
