import { Award, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Customer, Loan } from "@/lib/loan-data";
import { computeRepaymentScore, type RecoveryCase, type ScoreFactor } from "@/lib/recovery-engine";

export function getScoreBand(score: number): { label: string; colorClass: string; badgeClass: string } {
  if (score >= 700) {
    return {
      label: "Excellent",
      colorClass: "text-emerald-600",
      badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    };
  }
  if (score >= 550) {
    return {
      label: "Good (Flex Eligible)",
      colorClass: "text-sky-600",
      badgeClass: "border-sky-200 bg-sky-50 text-sky-700",
    };
  }
  if (score >= 500) {
    return {
      label: "Fair (Cat B Eligible)",
      colorClass: "text-amber-600",
      badgeClass: "border-amber-200 bg-amber-50 text-amber-700",
    };
  }
  return {
    label: "Needs Review",
    colorClass: "text-destructive",
    badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
  };
}

/**
 * Resolves the live EMI Credit Score (300-900) + generating factors for any customer or loan,
 * using their active RecoveryCase if present or computing directly from their primary loan.
 */
export function resolveEmiCreditScore(params: {
  customer: Customer;
  loan?: Loan | undefined;
  loans: Loan[];
  cases: RecoveryCase[];
}): { score: number; factors: ScoreFactor[]; sourceLabel: string } {
  const { customer, loan, loans, cases } = params;
  const targetLoan =
    loan ??
    loans.find((l) => l.customerId === customer.id && l.status === "Overdue") ??
    loans.find((l) => l.customerId === customer.id && l.status === "Active") ??
    loans.find((l) => l.customerId === customer.id);

  if (!targetLoan) {
    const base = customer.creditScore >= 740 ? 595 : customer.creditScore >= 670 ? 555 : 495;
    return {
      score: base,
      factors: [
        { label: "Base Institutional Score", impact: 520, detail: "Starting baseline (300–900 scale)" },
        {
          label: `Credit Bureau Standing (${customer.creditScore})`,
          impact: base - 520,
          detail: "No active loan schedule yet; bureau standing applied",
        },
      ],
      sourceLabel: "Profile Baseline",
    };
  }

  const linkedCase = cases.find((c) => c.loanId === targetLoan.id);
  if (linkedCase) {
    return {
      score: linkedCase.repaymentScore,
      factors: linkedCase.repaymentScoreFactors,
      sourceLabel: `${linkedCase.caseId} · ${targetLoan.id}`,
    };
  }

  const computed = computeRepaymentScore({
    customer,
    loan: targetLoan,
    dpd: 0,
    brokenPromises: 0,
    paymentState: "Unpaid",
  });
  return {
    score: computed.repaymentScore,
    factors: computed.repaymentScoreFactors,
    sourceLabel: targetLoan.id,
  };
}

/**
 * Highlighted EMI Credit Score Spotlight card used when applying for Flexible EMI
 * in the Borrower Portal and inspecting cases.
 */
export function EmiScoreSpotlight({
  score,
  factors,
  thresholdRequired,
  categoryLabel,
}: {
  score: number;
  factors: ScoreFactor[];
  thresholdRequired: number;
  categoryLabel: string;
}) {
  const band = getScoreBand(score);
  const eligible = score >= thresholdRequired;
  const pct = Math.max(4, Math.min(100, Math.round(((score - 300) / 600) * 100)));

  return (
    <div className="rounded-xl border border-sky-300/70 bg-gradient-to-br from-[oklch(0.22_0.09_292)] via-[oklch(0.29_0.12_288)] to-[oklch(0.42_0.13_240)] p-4 text-white shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-200 ring-1 ring-sky-300/30">
            <Award className="size-3" />
            Highlighted EMI Credit Score
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-4xl font-bold tracking-tight text-white">{score}</span>
            <span className="text-sm text-sky-200">/ 900</span>
            <span className="ml-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-sky-100">
              {band.label}
            </span>
          </div>
        </div>

        <div className="rounded-lg bg-white/10 px-3 py-2 text-right backdrop-blur">
          <p className="text-[10px] uppercase tracking-wide text-sky-200">{categoryLabel}</p>
          <p className="mt-0.5 flex items-center justify-end gap-1 text-xs font-semibold">
            {eligible ? (
              <>
                <CheckCircle2 className="size-3.5 text-emerald-300" />
                <span className="text-emerald-200">Eligible (Threshold {thresholdRequired}+)</span>
              </>
            ) : (
              <>
                <ShieldAlert className="size-3.5 text-amber-300" />
                <span className="text-amber-200">Below {thresholdRequired} (Manual Review)</span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Gauge bar */}
      <div className="mt-3">
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-sky-200/80">
          <span>300</span>
          <span>Threshold: {thresholdRequired}</span>
          <span>900</span>
        </div>
      </div>

      {/* Factor Breakdown */}
      <div className="mt-3 rounded-lg bg-white/10 p-3 backdrop-blur-sm">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-sky-200">
          Factors That Generated This Score
        </p>
        <div className="space-y-1.5">
          {factors.map((f) => (
            <div key={f.label} className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-medium text-white">{f.label}</span>
                <span className="ml-1.5 text-[10px] text-sky-200/80">· {f.detail}</span>
              </div>
              <span
                className={`shrink-0 font-mono text-xs font-semibold ${
                  f.impact >= 0 ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {f.label.startsWith("Base") ? f.impact : f.impact >= 0 ? `+${f.impact}` : f.impact}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Compact clickable EMI Credit Score badge with factor-breakdown popover
 * used across Customers, Loans, Collections, Overview, and Field Agent tables.
 */
export function EmiScorePill({
  score,
  factors,
  sourceLabel,
}: {
  score: number;
  factors: ScoreFactor[];
  sourceLabel?: string | undefined;
}) {
  const band = getScoreBand(score);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold transition-opacity hover:opacity-85 ${band.badgeClass}`}
          title="Click to inspect factors generating this EMI Credit Score"
        >
          <span>{score}/900</span>
          <Info className="size-3 opacity-75" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3 text-xs" align="end">
        <div className="flex items-center justify-between border-b pb-2">
          <div>
            <p className="font-semibold text-foreground">EMI Credit Score: {score} / 900</p>
            <p className="text-[11px] text-muted-foreground">
              {band.label} {sourceLabel ? `· ${sourceLabel}` : ""}
            </p>
          </div>
        </div>
        <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Generating Factors
        </p>
        <div className="mt-1.5 space-y-1.5">
          {factors.map((f) => (
            <div key={f.label} className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{f.label}</p>
                <p className="text-[10px] text-muted-foreground">{f.detail}</p>
              </div>
              <span
                className={`shrink-0 font-mono font-semibold ${
                  f.label.startsWith("Base")
                    ? "text-foreground"
                    : f.impact >= 0
                      ? "text-emerald-600"
                      : "text-destructive"
                }`}
              >
                {f.label.startsWith("Base") ? f.impact : f.impact >= 0 ? `+${f.impact}` : f.impact}
              </span>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
