import { calcEmi, outstanding, type Customer, type Loan } from "@/lib/loan-data";

export type UserRole =
  | "Bank Administrator"
  | "Collection Manager"
  | "Field Agent"
  | "Borrower / Customer";

export type BorrowerReason =
  | "Salary Delay"
  | "Already Paid"
  | "Disputed Amount"
  | "Job Loss / Hardship"
  | "Forgetfulness"
  | "Partial Capacity"
  | "Unknown";

export type PaymentVerificationState =
  | "Unpaid"
  | "Initiated"
  | "Provider Confirmed"
  | "Settled"
  | "Posted & Reconciled"
  | "Ambiguous";

export type RecoveryChannel =
  | "Digital Self-Cure"
  | "Field Agent"
  | "Human Hold / Review"
  | "Resolved";

export type CaseStatus =
  | "Open"
  | "Pending Payment Verification"
  | "Dispute Hold"
  | "Hardship Review"
  | "Flexibility Active"
  | "Promise Tracked"
  | "Resolved";

export interface ScoreFactor {
  label: string;
  impact: number; // positive increases risk priority, negative lowers it
  detail: string;
}

export interface ReasonClassification {
  reason: BorrowerReason;
  confidence: number; // 0-100
  evidencePhrase: string;
  uncertaintyNote: string;
  requiresHumanReview: boolean;
  isVerified: boolean;
  policyRule: string;
  recommendedAction: string;
}

export interface FlexibilityAssessment {
  eligible: boolean;
  category: "Category A (Higher-Income Disruption)" | "Category B (Lower-Income Capacity)" | "Standard Policy";
  repaymentScore: number; // 300-900 scale
  thresholdRequired: number;
  maxDefermentPercent: number;
  recommendedMonths: number;
  monthlyEmi: number;
  suggestedPartialPayNow: number;
  carriedForwardPerMonth: number;
  policyNote: string;
}

export interface PromiseToPay {
  id: string;
  promisedAmount: number;
  dueDate: string;
  status: "Pending" | "Kept" | "Broken";
  createdAt: string;
}

export interface FieldVisit {
  id: string;
  agentId: string;
  agentName: string;
  timestamp: string;
  outcome: "Contacted - Promise Taken" | "Contacted - Payment Collected" | "Borrower Unavailable" | "Dispute Raised" | "Address Stale";
  notes: string;
  repeatReason?: string | undefined;
  syncedFromOffline?: boolean | undefined;
}

export interface CommunicationEvent {
  id: string;
  timestamp: string;
  channel: "SMS" | "WhatsApp" | "Email" | "Call";
  template: string;
  status: "Sent" | "Blocked by Guardrail";
  reasonOrRule: string;
}

export interface FlexibilityPlan {
  status: "None" | "Requested" | "Approved" | "Rejected";
  category: FlexibilityAssessment["category"];
  requestedMonths: number;
  partialAmountNow: number;
  carriedForwardAmount: number;
  borrowerNote: string;
  managerNote?: string | undefined;
}

export interface RecoveryCase {
  caseId: string;
  loanId: string;
  customerId: string;
  dpd: number; // Days Past Due
  overdueAmount: number;
  status: CaseStatus;
  reportedMessage: string;
  classification: ReasonClassification;
  paymentState: PaymentVerificationState;
  pendingUtr?: string | undefined;
  pendingAmount?: number | undefined;
  riskPriorityScore: number; // 0-100 operational priority
  repaymentScore: number; // 300-900 repayment consistency score
  repaymentScoreFactors: ScoreFactor[];
  riskTier: "High" | "Medium" | "Low";
  scoreFactors: ScoreFactor[];
  channel: RecoveryChannel;
  assignedAgentId?: string | undefined;
  nextBestAction: string;
  managerDecision: "Pending Review" | "Approved" | "Overridden";
  overrideReason?: string | undefined;
  disputeNote?: string | undefined;
  disputeEvidence?: string | undefined;
  complaintActive: boolean;
  promise?: PromiseToPay | undefined;
  flexibility: FlexibilityPlan;
  visits: FieldVisit[];
  communications: CommunicationEvent[];
  sourceSystem: string;
  lastUpdated: string;
}

export interface FieldAgent {
  id: string;
  name: string;
  city: string;
  authorised: boolean;
  activeLoad: number;
  maxCapacity: number;
  qualityScore: number; // 0-100 based on compliance & verified resolutions
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  caseId: string;
  actor: string;
  role: UserRole;
  source: "Portal" | "AI Classifier" | "Payment Webhook" | "Guardrail Engine" | "Offline Sync" | "CSV Intake";
  action: string;
  beforeState: string;
  afterState: string;
  modelVersion?: string | undefined;
  confidence?: number | undefined;
  policyRule?: string | undefined;
  overrideReason?: string | undefined;
}

export interface OfflineSyncItem {
  id: string;
  caseId: string;
  agentId: string;
  agentName: string;
  timestamp: string;
  outcome: FieldVisit["outcome"];
  notes: string;
  repeatReason?: string | undefined;
  collectedAmount?: number | undefined;
  idempotencyKey: string;
}

export interface GuardrailResult {
  allowed: boolean;
  blockedReasons: string[];
  ruleRef: string;
}

export const MODEL_VERSION = "RecoverIQ-Rules+NLP-v1.4";
export const RBI_WINDOW_START_HOUR = 8;
export const RBI_WINDOW_END_HOUR = 19;
export const MAX_CONTACTS_PER_WEEK = 3;

/** Masks sensitive borrower identifiers for least-privilege views. */
export function maskPii(
  value: string,
  kind: "pan" | "phone" | "email",
  role: UserRole,
  unmaskAllowed: boolean,
): string {
  const canViewRaw =
    role === "Borrower / Customer" ||
    ((role === "Bank Administrator" || role === "Collection Manager") && unmaskAllowed);
  if (canViewRaw) return value;

  if (kind === "pan") {
    return value.length >= 6 ? `${value.slice(0, 3)}****${value.slice(-2)}` : "*****";
  }
  if (kind === "phone") {
    const clean = value.replace(/\s+/g, "");
    return clean.length >= 6 ? `${clean.slice(0, 3)}****${clean.slice(-3)}` : "***";
  }
  const [local, domain] = value.split("@");
  if (!local || !domain) return "***";
  return `${local.slice(0, 2)}***@${domain}`;
}

/**
 * Payment-truth gate: outbound collection nudges must pause when payment
 * is initiated with a reference, provider confirmed, settled, or reconciled.
 */
export function isCollectionSuppressedByPayment(state: PaymentVerificationState): boolean {
  return (
    state === "Initiated" ||
    state === "Provider Confirmed" ||
    state === "Settled" ||
    state === "Posted & Reconciled"
  );
}

/** PS rule: never show a case as Paid/Closed until payment system confirms reconciliation. */
export function isLoanPaidConfirmed(state: PaymentVerificationState): boolean {
  return state === "Posted & Reconciled";
}

interface ReasonRule {
  reason: BorrowerReason;
  patterns: RegExp[];
  baseConfidence: number;
  requiresHumanReview: boolean;
  policyRule: string;
  recommendedAction: string;
}

const REASON_RULES: ReasonRule[] = [
  {
    reason: "Disputed Amount",
    patterns: [/disput/i, /wrong\s*(amount|balance|charge)/i, /charged\s*twice/i, /penalty.*wrong/i, /galat/i, /extra\s*fee/i, /incorrect/i],
    baseConfidence: 95,
    requiresHumanReview: true,
    policyRule: "POL-DISPUTE-01: Mandatory dispute hold & grievance review before collection",
    recommendedAction: "Place on Dispute Hold, preserve evidence, and route to Finance/Grievance queue",
  },
  {
    reason: "Already Paid",
    patterns: [/already\s*paid/i, /paid\s*via\s*(upi|neft|gpay|phonepe)/i, /utr/i, /transaction\s*(id|ref)/i, /deducted/i, /bhar\s*diya/i, /pay\s*kar\s*diya/i],
    baseConfidence: 93,
    requiresHumanReview: true,
    policyRule: "POL-PAYTRUTH-02: Verify payment webhook/ledger before any outbound reminder",
    recommendedAction: "Set Pending Verification, match UTR/transaction ref, and suppress reminders",
  },
  {
    reason: "Job Loss / Hardship",
    patterns: [/job\s*loss/i, /laid\s*off/i, /layoff/i, /unemployed/i, /hospital/i, /medical/i, /hardship/i, /lost\s*my\s*job/i, /naukri/i],
    baseConfidence: 91,
    requiresHumanReview: true,
    policyRule: "POL-HARDSHIP-03: Route financial hardship to trained specialist & evaluate Category A/B flexibility",
    recommendedAction: "Pause automated pressure; route to Manager for Category A/B EMI flexibility review",
  },
  {
    reason: "Salary Delay",
    patterns: [/salary\s*(delay|late|pending|not\s*credited)/i, /payroll/i, /paycheck/i, /tankhwah/i, /15th/i, /next\s*week/i],
    baseConfidence: 92,
    requiresHumanReview: false,
    policyRule: "POL-TIMING-04: Record reported salary date and schedule single policy-approved PTP follow-up",
    recommendedAction: "Record Promise-to-Pay on expected salary credit date; avoid field escalation",
  },
  {
    reason: "Partial Capacity",
    patterns: [/partial/i, /only\s*afford/i, /part\s*payment/i, /half/i, /can\s*pay\s*₹?\s*\d+/i, /thoda/i, /kam\s*paise/i],
    baseConfidence: 87,
    requiresHumanReview: true,
    policyRule: "POL-FLEX-05: Evaluate Category B partial EMI carry-forward plan with Manager approval",
    recommendedAction: "Propose partial EMI arrangement and carry forward remaining balance under approved terms",
  },
  {
    reason: "Forgetfulness",
    patterns: [/forgot/i, /missed\s*the\s*date/i, /out\s*of\s*town/i, /didn'?t\s*notice/i, /bhool/i, /remind/i],
    baseConfidence: 88,
    requiresHumanReview: false,
    policyRule: "POL-SELFCURE-06: Send one respectful digital self-cure link within permitted RBI hours",
    recommendedAction: "Send single preferred-channel digital payment link (SMS/WhatsApp)",
  },
];

/**
 * Explainable Borrower Situation Classifier.
 * Always preserves reported-vs-verified distinction and keeps "Unknown" valid.
 */
export function classifyBorrowerReason(message: string): ReasonClassification {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length < 6) {
    return {
      reason: "Unknown",
      confidence: 42,
      evidencePhrase: trimmed || "(No borrower statement recorded)",
      uncertaintyNote: "Insufficient borrower statement; 'Unknown' retained and routed for gentle verification.",
      requiresHumanReview: true,
      isVerified: false,
      policyRule: "POL-UNKNOWN-00: Never guess borrower hardship or intent from sparse text",
      recommendedAction: "Request clarification via single compliant digital check-in or human call",
    };
  }

  for (const rule of REASON_RULES) {
    for (const pattern of rule.patterns) {
      const match = trimmed.match(pattern);
      if (match) {
        const idx = match.index ?? 0;
        const start = Math.max(0, idx - 18);
        const end = Math.min(trimmed.length, idx + match[0].length + 28);
        const evidencePhrase = trimmed.slice(start, end).trim();
        const confidence = Math.min(98, rule.baseConfidence + (trimmed.length > 40 ? 2 : 0));
        return {
          reason: rule.reason,
          confidence,
          evidencePhrase,
          uncertaintyNote: rule.requiresHumanReview
            ? "Borrower-reported statement requires verification / human review before final action."
            : "High-confidence timing/forgetfulness signal; policy-gated automated follow-up permitted.",
          requiresHumanReview: rule.requiresHumanReview || confidence < 72,
          isVerified: false,
          policyRule: rule.policyRule,
          recommendedAction: rule.recommendedAction,
        };
      }
    }
  }

  return {
    reason: "Unknown",
    confidence: 54,
    evidencePhrase: trimmed.slice(0, 64),
    uncertaintyNote: "Low confidence (<72%); model abstains and routes to human review.",
    requiresHumanReview: true,
    isVerified: false,
    policyRule: "POL-LOWCONF-07: Low-confidence statements must be reviewed by human staff",
    recommendedAction: "Assign human verification review before triggering recovery escalation",
  };
}

/**
 * Computes the defined 300-900 EMI Credit / Repayment Score with full factor breakdown.
 */
export function computeRepaymentScore(params: {
  customer: Customer;
  loan: Loan;
  dpd: number;
  brokenPromises: number;
  paymentState: PaymentVerificationState;
}): { repaymentScore: number; repaymentScoreFactors: ScoreFactor[] } {
  const { customer, loan, dpd, brokenPromises, paymentState } = params;
  const emiCompletionRatio = loan.tenure > 0 ? loan.paidEmis / loan.tenure : 0;

  const base = 520;
  const emiPts = Math.round(emiCompletionRatio * 180);
  const creditPts = customer.creditScore >= 740 ? 75 : customer.creditScore >= 670 ? 35 : -25;
  const dpdPenalty = -Math.min(180, dpd * 3);
  const ptpPenalty = -(brokenPromises * 45);
  const reconciledBonus = isLoanPaidConfirmed(paymentState) ? 60 : 0;

  const factors: ScoreFactor[] = [
    { label: "Base Institutional Score", impact: base, detail: "Starting baseline (300–900 scale)" },
    {
      label: `Completed EMIs (${loan.paidEmis}/${loan.tenure})`,
      impact: emiPts,
      detail: `${Math.round(emiCompletionRatio * 100)}% of loan schedule paid consistently`,
    },
    {
      label: `Credit Bureau Standing (${customer.creditScore})`,
      impact: creditPts,
      detail: customer.creditScore >= 740 ? "Strong bureau history (740+)" : customer.creditScore >= 670 ? "Moderate bureau history" : "Sub-670 bureau band",
    },
  ];

  if (dpdPenalty !== 0) {
    factors.push({
      label: `Days Past Due (${dpd}d)`,
      impact: dpdPenalty,
      detail: "-3 pts per day past due (capped at -180)",
    });
  }
  if (ptpPenalty !== 0) {
    factors.push({
      label: `Broken Promises (${brokenPromises})`,
      impact: ptpPenalty,
      detail: "-45 pts per unfulfilled commitment",
    });
  }
  if (reconciledBonus > 0) {
    factors.push({
      label: "Verified Payment Reconciled",
      impact: reconciledBonus,
      detail: "Gateway-confirmed settlement bonus",
    });
  }

  const raw = base + emiPts + creditPts + dpdPenalty + ptpPenalty + reconciledBonus;
  const repaymentScore = Math.max(300, Math.min(900, raw));
  return { repaymentScore, repaymentScoreFactors: factors };
}

/**
 * Deterministic, auditable scoring engine (no protected attributes used).
 * Repayment Score: 300-900 scale (used for Category A/B flexibility thresholds).
 * Risk Priority Score: 0-100 scale (used for operational work queue & channel routing).
 */
export function evaluateCaseScoring(params: {
  customer: Customer;
  loan: Loan;
  dpd: number;
  brokenPromises: number;
  paymentState: PaymentVerificationState;
  classification: ReasonClassification;
  disputeActive: boolean;
  hardshipActive: boolean;
}): {
  repaymentScore: number;
  repaymentScoreFactors: ScoreFactor[];
  riskPriorityScore: number;
  riskTier: "High" | "Medium" | "Low";
  scoreFactors: ScoreFactor[];
  channel: RecoveryChannel;
} {
  const { customer, loan, dpd, brokenPromises, paymentState, classification, disputeActive, hardshipActive } = params;
  const emiCompletionRatio = loan.tenure > 0 ? loan.paidEmis / loan.tenure : 0;
  const book = outstanding(loan);

  // 1) Defined Repayment Score (300 - 900) with transparent factor breakdown
  const { repaymentScore, repaymentScoreFactors } = computeRepaymentScore({
    customer,
    loan,
    dpd,
    brokenPromises,
    paymentState,
  });

  // 2) Operational Risk Priority Score (0 - 100) with SHAP-style factor attribution
  const factors: ScoreFactor[] = [];

  const dpdImpact = Math.min(35, Math.round(dpd * 0.7));
  factors.push({ label: `Days Past Due (${dpd}d)`, impact: dpdImpact, detail: dpd >= 30 ? "Aged delinquency band" : "Early-stage bucket" });

  const exposureImpact = book >= 1500000 ? 24 : book >= 500000 ? 16 : 9;
  factors.push({ label: "Outstanding Exposure", impact: exposureImpact, detail: `${Math.round(book / 1000)}k remaining principal` });

  const ptpImpact = Math.min(20, brokenPromises * 10);
  if (ptpImpact > 0) {
    factors.push({ label: `Broken Promises (${brokenPromises})`, impact: ptpImpact, detail: "Unfulfilled prior commitments" });
  }

  const historyCredit = emiCompletionRatio >= 0.35 ? -14 : -5;
  factors.push({ label: `Completed EMIs (${loan.paidEmis}/${loan.tenure})`, impact: historyCredit, detail: "Prior repayment consistency reduces urgency" });

  let holdRelief = 0;
  if (isCollectionSuppressedByPayment(paymentState)) {
    holdRelief = -35;
    factors.push({ label: `Payment State (${paymentState})`, impact: holdRelief, detail: "Payment-truth gate suppresses priority" });
  } else if (disputeActive) {
    holdRelief = -25;
    factors.push({ label: "Active Dispute Hold", impact: holdRelief, detail: "Escalation paused pending grievance audit" });
  } else if (classification.reason === "Salary Delay") {
    holdRelief = -10;
    factors.push({ label: "Reported Salary Delay", impact: holdRelief, detail: "Predictable timing window lowers field need" });
  }

  const basePriority = 22;
  const rawPriority = basePriority + dpdImpact + exposureImpact + ptpImpact + historyCredit + holdRelief;
  const riskPriorityScore = Math.max(5, Math.min(99, rawPriority));

  const riskTier: "High" | "Medium" | "Low" =
    riskPriorityScore >= 65 ? "High" : riskPriorityScore >= 40 ? "Medium" : "Low";

  let channel: RecoveryChannel;
  if (isLoanPaidConfirmed(paymentState)) {
    channel = "Resolved";
  } else if (
    disputeActive ||
    hardshipActive ||
    isCollectionSuppressedByPayment(paymentState) ||
    classification.reason === "Job Loss / Hardship" ||
    classification.reason === "Disputed Amount" ||
    classification.reason === "Already Paid"
  ) {
    channel = "Human Hold / Review";
  } else if (riskTier === "High") {
    channel = "Field Agent";
  } else {
    channel = "Digital Self-Cure";
  }

  return { repaymentScore, repaymentScoreFactors, riskPriorityScore, riskTier, scoreFactors: factors, channel };
}

/**
 * Intelligent EMI Flexibility Evaluator (Category A & Category B from Project Report).
 * Clarifies Page 7 definitions explicitly:
 * - Category A: Annual income >= ₹6L (~₹10L profile), threshold >= 550, up to 40% of remaining outstanding principal/EMI burden deferred 3-6 months.
 * - Category B: Annual income <= ₹2.4L (<₹2L profile), threshold >= 500, 5-6 months partial EMI arrangement with carry-forward.
 */
export function evaluateEmiFlexibility(
  customer: Customer,
  loan: Loan,
  repaymentScore: number,
  proposedPartialNow?: number,
): FlexibilityAssessment {
  const annualIncome = customer.income * 12;
  const monthlyEmi = Math.round(calcEmi(loan.amount, loan.rate, loan.tenure));
  const remOutstanding = Math.round(outstanding(loan));

  if (annualIncome >= 600000) {
    const thresholdRequired = 550;
    const eligible = repaymentScore >= thresholdRequired;
    const maxDeferrable = Math.round(remOutstanding * 0.4);
    return {
      eligible,
      category: "Category A (Higher-Income Disruption)",
      repaymentScore,
      thresholdRequired,
      maxDefermentPercent: 40,
      recommendedMonths: 4,
      monthlyEmi,
      suggestedPartialPayNow: Math.round(monthlyEmi * 0.5),
      carriedForwardPerMonth: Math.round((monthlyEmi * 0.5)),
      policyNote: eligible
        ? `Eligible for up to 40% (${Math.round(maxDeferrable / 1000)}k) temporary deferment over 3–4 months subject to Manager sign-off.`
        : `Repayment score ${repaymentScore} is below Category A threshold (${thresholdRequired}); requires manual hardship review.`,
    };
  }

  if (annualIncome <= 240000) {
    const thresholdRequired = 500;
    const eligible = repaymentScore >= thresholdRequired;
    const partialNow = proposedPartialNow ?? Math.min(monthlyEmi, Math.max(1500, Math.round(monthlyEmi * 0.25)));
    const carriedForward = Math.max(0, monthlyEmi - partialNow);
    return {
      eligible,
      category: "Category B (Lower-Income Capacity)",
      repaymentScore,
      thresholdRequired,
      maxDefermentPercent: 35,
      recommendedMonths: 6,
      monthlyEmi,
      suggestedPartialPayNow: partialNow,
      carriedForwardPerMonth: carriedForward,
      policyNote: eligible
        ? `Eligible for 5–6 month partial EMI plan: pay ₹${partialNow.toLocaleString("en-IN")} now and carry forward ₹${carriedForward.toLocaleString("en-IN")} under approved schedule.`
        : `Repayment score ${repaymentScore} is below Category B threshold (${thresholdRequired}); route to supervisor review.`,
    };
  }

  const thresholdRequired = 525;
  const eligible = repaymentScore >= thresholdRequired;
  const partialNow = proposedPartialNow ?? Math.round(monthlyEmi * 0.5);
  return {
    eligible,
    category: "Standard Policy",
    repaymentScore,
    thresholdRequired,
    maxDefermentPercent: 25,
    recommendedMonths: 3,
    monthlyEmi,
    suggestedPartialPayNow: partialNow,
    carriedForwardPerMonth: Math.max(0, monthlyEmi - partialNow),
    policyNote: eligible
      ? "Eligible for short-term 3-month bridged EMI schedule pending Collection Manager approval."
      : "Score below standard flexibility threshold; standard follow-up applies.",
  };
}

/**
 * RBI Fair-Practice & Contact Guardrail Check (12 Aug 2022 Circular).
 * Enforces 08:00-19:00 IST contact window, frequency cap, payment truth, dispute & complaint holds.
 */
export function checkEthicalGuardrail(
  recoveryCase: RecoveryCase,
  currentHourIst: number,
  channel: "SMS" | "WhatsApp" | "Email" | "Call" | "Field Visit",
): GuardrailResult {
  const blockedReasons: string[] = [];

  if (currentHourIst < RBI_WINDOW_START_HOUR || currentHourIst >= RBI_WINDOW_END_HOUR) {
    blockedReasons.push(`Outside RBI permitted hours (08:00–19:00 IST; current ${String(currentHourIst).padStart(2, "0")}:00 IST).`);
  }

  if (isCollectionSuppressedByPayment(recoveryCase.paymentState)) {
    blockedReasons.push(`Payment-Truth Gate active: payment is '${recoveryCase.paymentState}' — reminders suppressed.`);
  }

  if (recoveryCase.status === "Dispute Hold") {
    blockedReasons.push("Dispute Hold active: all ordinary collection outreach paused pending grievance audit.");
  }

  if (recoveryCase.status === "Hardship Review") {
    blockedReasons.push("Hardship Review hold active: automated pressure paused pending specialist evaluation.");
  }

  if (recoveryCase.complaintActive) {
    blockedReasons.push("Active Borrower Complaint linked: outbound contact restricted until grievance resolution.");
  }

  const recentSentCount = recoveryCase.communications.filter((c) => c.status === "Sent").length;
  if (channel !== "Field Visit" && recentSentCount >= MAX_CONTACTS_PER_WEEK) {
    blockedReasons.push(`Frequency cap reached (${recentSentCount}/${MAX_CONTACTS_PER_WEEK} outbound nudges logged).`);
  }

  return {
    allowed: blockedReasons.length === 0,
    blockedReasons,
    ruleRef: "RBI/2022-23/108 (Recovery Agent Conduct) + RecoverIQ Ethical Control Plane",
  };
}

/** Rules-based Field Agent allocation by city proximity, authorisation, workload and quality. */
export function allocateBestAgent(city: string, agents: FieldAgent[]): FieldAgent | undefined {
  const authorised = agents.filter((a) => a.authorised && a.activeLoad < a.maxCapacity);
  if (authorised.length === 0) return undefined;

  const sameCity = authorised.filter((a) => a.city.toLowerCase() === city.toLowerCase());
  const pool = sameCity.length > 0 ? sameCity : authorised;

  return [...pool].sort((a, b) => {
    const loadDiff = a.activeLoad - b.activeLoad;
    if (loadDiff !== 0) return loadDiff;
    return b.qualityScore - a.qualityScore;
  })[0];
}

export interface AgentLeaderboardRow {
  agent: FieldAgent;
  assignedCases: number;
  visitsLogged: number;
  verifiedResolutions: number;
  promisesKept: number;
  complianceExceptions: number;
  compositeScore: number;
}

/** Real-data Agent Leaderboard — zero fabricated rankings. */
export function computeAgentLeaderboard(
  agents: FieldAgent[],
  cases: RecoveryCase[],
  auditLog: AuditEvent[],
): AgentLeaderboardRow[] {
  return agents
    .map((agent) => {
      const myCases = cases.filter((c) => c.assignedAgentId === agent.id);
      const visitsLogged = cases.reduce(
        (sum, c) => sum + c.visits.filter((v) => v.agentId === agent.id).length,
        0,
      );
      const verifiedResolutions = myCases.filter((c) => isLoanPaidConfirmed(c.paymentState)).length;
      const promisesKept = myCases.filter((c) => c.promise?.status === "Kept").length;
      const complianceExceptions = auditLog.filter(
        (e) => e.actor === agent.name && e.policyRule?.includes("BLOCKED"),
      ).length;

      const compositeScore = Math.max(
        0,
        verifiedResolutions * 30 + promisesKept * 15 + visitsLogged * 8 + agent.qualityScore - complianceExceptions * 25,
      );

      return {
        agent,
        assignedCases: myCases.length,
        visitsLogged,
        verifiedResolutions,
        promisesKept,
        complianceExceptions,
        compositeScore,
      };
    })
    .sort((a, b) => b.compositeScore - a.compositeScore);
}
