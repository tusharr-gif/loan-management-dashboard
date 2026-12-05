import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import {
  calcEmi,
  seedCustomers,
  seedLoans,
  seedPayments,
  type Customer,
  type Loan,
  type Payment,
} from "@/lib/loan-data";
import {
  allocateBestAgent,
  checkEthicalGuardrail,
  classifyBorrowerReason,
  evaluateCaseScoring,
  evaluateEmiFlexibility,
  isLoanPaidConfirmed,
  MODEL_VERSION,
  type AuditEvent,
  type FieldAgent,
  type FieldVisit,
  type OfflineSyncItem,
  type PaymentVerificationState,
  type RecoveryCase,
  type UserRole,
} from "@/lib/recovery-engine";

export interface CsvIntakeResult {
  added: number;
  skippedDuplicates: string[];
}

interface Store {
  role: UserRole;
  setRole: (role: UserRole) => void;
  unmaskPii: boolean;
  setUnmaskPii: (unmask: boolean) => void;
  simulatedHourIst: number;
  setSimulatedHourIst: (hour: number) => void;
  isOffline: boolean;
  setIsOffline: (offline: boolean) => void;
  customers: Customer[];
  loans: Loan[];
  payments: Payment[];
  cases: RecoveryCase[];
  agents: FieldAgent[];
  auditLog: AuditEvent[];
  offlineQueue: OfflineSyncItem[];
  processedWebhookKeys: string[];
  addCustomer: (c: Omit<Customer, "id" | "joined">) => void;
  addLoan: (l: Omit<Loan, "id" | "paidEmis" | "status" | "startDate">) => void;
  setStatus: (id: string, status: Loan["status"]) => void;
  recordPayment: (loanId: string, mode: Payment["mode"]) => void;
  intakeCasesFromCsv: (csvText: string) => CsvIntakeResult;
  submitBorrowerReason: (caseId: string, message: string, utr?: string) => void;
  simulatePaymentWebhook: (
    caseId: string,
    nextState: PaymentVerificationState,
    amount: number,
    utr: string,
    idempotencyKey: string,
  ) => { accepted: boolean; message: string };
  requestFlexibility: (
    caseId: string,
    partialAmountNow: number,
    requestedMonths: number,
    borrowerNote: string,
  ) => void;
  reviewFlexibility: (caseId: string, approved: boolean, managerNote: string) => void;
  sendDigitalNudge: (
    caseId: string,
    channel: "SMS" | "WhatsApp" | "Email",
    template: string,
  ) => { allowed: boolean; reasons: string[] };
  logPromiseToPay: (caseId: string, promisedAmount: number, dueDate: string) => void;
  markPromiseOutcome: (caseId: string, outcome: "Kept" | "Broken") => void;
  approveOrOverrideAction: (
    caseId: string,
    decision: "Approved" | "Overridden",
    actionText: string,
    overrideReason?: string,
  ) => void;
  reassignAgent: (caseId: string, agentId: string, reason: string) => void;
  logFieldVisit: (
    caseId: string,
    agentId: string,
    outcome: FieldVisit["outcome"],
    notes: string,
    repeatReason?: string,
    collectedAmount?: number,
  ) => { queuedOffline: boolean; message: string };
  syncOfflineQueue: () => number;
  raiseDisputeOrComplaint: (
    caseId: string,
    kind: "Dispute" | "Complaint",
    details: string,
    evidence?: string,
  ) => void;
  resolveDispute: (caseId: string, resolution: string) => void;
}

const Ctx = createContext<Store | null>(null);
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString().slice(0, 19).replace("T", " ");

const seedAgents: FieldAgent[] = [
  { id: "AG-01", name: "Rajesh Kulkarni", city: "Mumbai", authorised: true, activeLoad: 2, maxCapacity: 8, qualityScore: 92 },
  { id: "AG-02", name: "Deepak Verma", city: "Delhi", authorised: true, activeLoad: 1, maxCapacity: 8, qualityScore: 89 },
  { id: "AG-03", name: "Harshil Shah", city: "Ahmedabad", authorised: true, activeLoad: 1, maxCapacity: 7, qualityScore: 94 },
  { id: "AG-04", name: "Prakash Rao", city: "Bengaluru", authorised: true, activeLoad: 1, maxCapacity: 8, qualityScore: 87 },
  { id: "AG-05", name: "Mahendra Rathore", city: "Jaipur", authorised: true, activeLoad: 1, maxCapacity: 6, qualityScore: 90 },
];

function buildSeedCase(params: {
  caseId: string;
  loanId: string;
  dpd: number;
  brokenPromises: number;
  reportedMessage: string;
  paymentState: PaymentVerificationState;
  statusOverride?: RecoveryCase["status"];
  pendingUtr?: string;
  pendingAmount?: number;
  assignedAgentId?: string;
  disputeNote?: string;
  disputeEvidence?: string;
  promise?: RecoveryCase["promise"];
  visits?: FieldVisit[];
  communications?: RecoveryCase["communications"];
}): RecoveryCase {
  const loan = seedLoans.find((l) => l.id === params.loanId)!;
  const customer = seedCustomers.find((c) => c.id === loan.customerId)!;
  const emi = Math.round(calcEmi(loan.amount, loan.rate, loan.tenure));
  const classification = classifyBorrowerReason(params.reportedMessage);
  const disputeActive = params.statusOverride === "Dispute Hold" || classification.reason === "Disputed Amount";
  const hardshipActive = params.statusOverride === "Hardship Review" || classification.reason === "Job Loss / Hardship";
  const scoring = evaluateCaseScoring({
    customer,
    loan,
    dpd: params.dpd,
    brokenPromises: params.brokenPromises,
    paymentState: params.paymentState,
    classification,
    disputeActive,
    hardshipActive,
  });
  const flexAssess = evaluateEmiFlexibility(customer, loan, scoring.repaymentScore);

  const status: RecoveryCase["status"] =
    params.statusOverride ??
    (disputeActive
      ? "Dispute Hold"
      : hardshipActive
        ? "Hardship Review"
        : params.paymentState === "Provider Confirmed" || params.paymentState === "Initiated"
          ? "Pending Payment Verification"
          : params.promise?.status === "Pending"
            ? "Promise Tracked"
            : "Open");

  return {
    caseId: params.caseId,
    loanId: loan.id,
    customerId: customer.id,
    dpd: params.dpd,
    overdueAmount: emi,
    status,
    reportedMessage: params.reportedMessage,
    classification,
    paymentState: params.paymentState,
    pendingUtr: params.pendingUtr,
    pendingAmount: params.pendingAmount,
    riskPriorityScore: scoring.riskPriorityScore,
    repaymentScore: scoring.repaymentScore,
    repaymentScoreFactors: scoring.repaymentScoreFactors,
    riskTier: scoring.riskTier,
    scoreFactors: scoring.scoreFactors,
    channel: scoring.channel,
    assignedAgentId: params.assignedAgentId,
    nextBestAction: classification.recommendedAction,
    managerDecision: "Pending Review",
    disputeNote: params.disputeNote,
    disputeEvidence: params.disputeEvidence,
    complaintActive: false,
    promise: params.promise,
    flexibility: {
      status: "None",
      category: flexAssess.category,
      requestedMonths: flexAssess.recommendedMonths,
      partialAmountNow: flexAssess.suggestedPartialPayNow,
      carriedForwardAmount: flexAssess.carriedForwardPerMonth,
      borrowerNote: "",
    },
    visits: params.visits ?? [],
    communications: params.communications ?? [],
    sourceSystem: "Core LMS Sync",
    lastUpdated: "2026-12-05 11:20:00",
  };
}

const seedCases: RecoveryCase[] = [
  buildSeedCase({
    caseId: "CASE-101",
    loanId: "LN-24003",
    dpd: 14,
    brokenPromises: 0,
    reportedMessage: "My salary got delayed by 10 days due to company payroll cycle shift, will pay by 15th.",
    paymentState: "Unpaid",
    assignedAgentId: "AG-03",
    promise: { id: "PTP-101", promisedAmount: 55834, dueDate: "2026-12-15", status: "Pending", createdAt: "2026-12-04" },
    communications: [
      { id: "COM-1", timestamp: "2026-12-04 11:15", channel: "WhatsApp", template: "Soft Check-In & Reason Capture", status: "Sent", reasonOrRule: "POL-TIMING-04" },
    ],
  }),
  buildSeedCase({
    caseId: "CASE-102",
    loanId: "LN-25005",
    dpd: 9,
    brokenPromises: 0,
    reportedMessage: "I already paid ₹4,500 via UPI yesterday (UTR 432198765432), why is it still showing overdue?",
    paymentState: "Provider Confirmed",
    statusOverride: "Pending Payment Verification",
    pendingUtr: "432198765432",
    pendingAmount: 4500,
    assignedAgentId: "AG-05",
    communications: [
      { id: "COM-2", timestamp: "2026-12-05 09:40", channel: "SMS", template: "Automated Overdue Reminder", status: "Blocked by Guardrail", reasonOrRule: "Payment-Truth Gate: Provider Confirmed (Pending Ledger Post)" },
    ],
  }),
  buildSeedCase({
    caseId: "CASE-103",
    loanId: "LN-25010",
    dpd: 19,
    brokenPromises: 0,
    reportedMessage: "Late penalty of ₹3,200 was charged twice on my account; the total outstanding amount is wrong.",
    paymentState: "Unpaid",
    statusOverride: "Dispute Hold",
    assignedAgentId: "AG-01",
    disputeNote: "Borrower alleges duplicate ₹3,200 late fee entry in November statement.",
    disputeEvidence: "Statement ref #NOV-25010-FEE-DUP",
  }),
  buildSeedCase({
    caseId: "CASE-104",
    loanId: "LN-25011",
    dpd: 26,
    brokenPromises: 0,
    reportedMessage: "I lost my job in a company layoff last month and need temporary EMI flexibility for 4 months.",
    paymentState: "Unpaid",
    statusOverride: "Hardship Review",
    assignedAgentId: "AG-01",
  }),
  buildSeedCase({
    caseId: "CASE-105",
    loanId: "LN-25012",
    dpd: 18,
    brokenPromises: 0,
    reportedMessage: "Monthly income is tight right now; I can only afford ₹2,000 partial payment this month out of ₹8,000.",
    paymentState: "Unpaid",
    assignedAgentId: "AG-02",
  }),
  buildSeedCase({
    caseId: "CASE-106",
    loanId: "LN-25004",
    dpd: 5,
    brokenPromises: 0,
    reportedMessage: "I was travelling out of town and forgot the due date, please share UPI payment link.",
    paymentState: "Unpaid",
    assignedAgentId: "AG-04",
  }),
  buildSeedCase({
    caseId: "CASE-107",
    loanId: "LN-25014",
    dpd: 42,
    brokenPromises: 2,
    reportedMessage: "Will try to arrange funds soon.",
    paymentState: "Unpaid",
    assignedAgentId: "AG-01",
    promise: { id: "PTP-107", promisedAmount: 17884, dueDate: "2026-11-29", status: "Broken", createdAt: "2026-11-24" },
    visits: [
      { id: "VST-107", agentId: "AG-01", agentName: "Rajesh Kulkarni", timestamp: "2026-12-02 15:10", outcome: "Borrower Unavailable", notes: "Door locked at registered Andheri address; neighbour confirmed evening availability." },
    ],
  }),
];

const seedAuditLog: AuditEvent[] = [
  {
    id: "AUD-1001",
    timestamp: "2026-12-05 09:40:12",
    caseId: "CASE-102",
    actor: "Guardrail Engine",
    role: "Bank Administrator",
    source: "Guardrail Engine",
    action: "BLOCKED outbound SMS reminder",
    beforeState: "Scheduled Reminder",
    afterState: "Suppressed (Pending Verification)",
    policyRule: "POL-PAYTRUTH-02",
  },
  {
    id: "AUD-1002",
    timestamp: "2026-12-05 10:05:44",
    caseId: "CASE-103",
    actor: "AI Situation Classifier",
    role: "Collection Manager",
    source: "AI Classifier",
    action: "Classified Disputed Amount & triggered Dispute Hold",
    beforeState: "Open",
    afterState: "Dispute Hold",
    modelVersion: MODEL_VERSION,
    confidence: 95,
    policyRule: "POL-DISPUTE-01",
  },
  {
    id: "AUD-1003",
    timestamp: "2026-12-05 10:22:18",
    caseId: "CASE-104",
    actor: "AI Situation Classifier",
    role: "Collection Manager",
    source: "AI Classifier",
    action: "Classified Job Loss / Hardship & routed to Manager Category A review",
    beforeState: "Open",
    afterState: "Hardship Review",
    modelVersion: MODEL_VERSION,
    confidence: 91,
    policyRule: "POL-HARDSHIP-03",
  },
];

function recomputeCaseMetrics(c: RecoveryCase, customers: Customer[], loans: Loan[]): RecoveryCase {
  const loan = loans.find((l) => l.id === c.loanId);
  const customer = customers.find((x) => x.id === c.customerId);
  if (!loan || !customer) return c;

  const brokenCount = c.promise?.status === "Broken" ? 1 : 0;
  const scoring = evaluateCaseScoring({
    customer,
    loan,
    dpd: c.dpd,
    brokenPromises: brokenCount,
    paymentState: c.paymentState,
    classification: c.classification,
    disputeActive: c.status === "Dispute Hold",
    hardshipActive: c.status === "Hardship Review",
  });

  return {
    ...c,
    riskPriorityScore: scoring.riskPriorityScore,
    repaymentScore: scoring.repaymentScore,
    repaymentScoreFactors: scoring.repaymentScoreFactors,
    riskTier: scoring.riskTier,
    scoreFactors: scoring.scoreFactors,
    channel: c.status === "Resolved" ? "Resolved" : scoring.channel,
    lastUpdated: nowIso(),
  };
}

export function LoanStoreProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<UserRole>("Collection Manager");
  const [unmaskPii, setUnmaskPii] = useState(false);
  const [simulatedHourIst, setSimulatedHourIst] = useState(14); // 2:00 PM IST inside RBI 8 AM - 7 PM window
  const [isOffline, setIsOffline] = useState(false);

  const [customers, setCustomers] = useState<Customer[]>(seedCustomers);
  const [loans, setLoans] = useState<Loan[]>(seedLoans);
  const [payments, setPayments] = useState<Payment[]>(seedPayments);
  const [cases, setCases] = useState<RecoveryCase[]>(seedCases);
  const [agents, setAgents] = useState<FieldAgent[]>(seedAgents);
  const [auditLog, setAuditLog] = useState<AuditEvent[]>(seedAuditLog);
  const [offlineQueue, setOfflineQueue] = useState<OfflineSyncItem[]>([]);
  const [processedWebhookKeys, setProcessedWebhookKeys] = useState<string[]>([
    "WHK-SEED-432198765432-PROV",
  ]);

  const appendAudit = (entry: Omit<AuditEvent, "id" | "timestamp">) => {
    setAuditLog((prev) => [
      {
        ...entry,
        id: `AUD-${1001 + prev.length}`,
        timestamp: nowIso(),
      },
      ...prev,
    ]);
  };

  const store = useMemo<Store>(
    () => ({
      role,
      setRole,
      unmaskPii,
      setUnmaskPii,
      simulatedHourIst,
      setSimulatedHourIst,
      isOffline,
      setIsOffline,
      customers,
      loans,
      payments,
      cases,
      agents,
      auditLog,
      offlineQueue,
      processedWebhookKeys,

      addCustomer: (c) =>
        setCustomers((p) => [...p, { ...c, id: `C${1001 + p.length}`, joined: today() }]),

      addLoan: (l) =>
        setLoans((p) => [
          { ...l, id: `LN-26${String(p.length + 1).padStart(3, "0")}`, paidEmis: 0, status: "Pending", startDate: today() },
          ...p,
        ]),

      setStatus: (id, status) => setLoans((p) => p.map((l) => (l.id === id ? { ...l, status } : l))),

      recordPayment: (loanId, mode) => {
        const loan = loans.find((l) => l.id === loanId);
        if (!loan) return;
        const paid = loan.paidEmis + 1;
        const emiAmt = Math.round(calcEmi(loan.amount, loan.rate, loan.tenure));
        setLoans((p) =>
          p.map((l) => (l.id === loanId ? { ...l, paidEmis: paid, status: paid >= l.tenure ? "Closed" : "Active" } : l)),
        );
        setPayments((p) => [
          { id: `P${9001 + p.length}`, loanId, amount: emiAmt, date: today(), mode, utr: `${mode}${Date.now().toString().slice(-8)}`, verified: true },
          ...p,
        ]);
      },

      intakeCasesFromCsv: (csvText) => {
        const lines = csvText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const skippedDuplicates: string[] = [];
        let added = 0;

        const nextCustomers = [...customers];
        const nextLoans = [...loans];
        const nextCases = [...cases];

        for (const line of lines) {
          if (line.toLowerCase().startsWith("loanid,")) continue;
          const parts = line.split(",").map((s) => s.trim());
          const loanId = parts[0];
          if (!loanId) continue;

          // Enforce exactly 1 active case per loan account
          const exists = nextCases.some((c) => c.loanId === loanId && c.status !== "Resolved");
          if (exists) {
            skippedDuplicates.push(loanId);
            continue;
          }

          const customerName = parts[1] || `Borrower ${loanId}`;
          const city = parts[2] || "Mumbai";
          const overdueAmount = Number(parts[3]) || 12500;
          const dpd = Number(parts[4]) || 12;
          const reportedMessage = parts[5] || "No reason reported yet.";

          const foundLoan = nextLoans.find((l) => l.id === loanId);
          let loan = foundLoan;
          let customer = foundLoan ? nextCustomers.find((c) => c.id === foundLoan.customerId) : undefined;

          if (!customer) {
            customer = {
              id: `C${1001 + nextCustomers.length}`,
              name: customerName,
              phone: `98${String(10000000 + nextCustomers.length * 12345).slice(0, 8)}`,
              email: `${customerName.toLowerCase().replace(/\s+/g, ".")}@example.in`,
              city,
              pan: `CSVPD${String(1000 + nextCustomers.length)}A`,
              income: 65000,
              creditScore: 690,
              joined: today(),
            };
            nextCustomers.push(customer);
          }

          if (!loan) {
            loan = {
              id: loanId,
              customerId: customer.id,
              type: "Personal",
              amount: overdueAmount * 24,
              rate: 12,
              tenure: 24,
              startDate: "2025-01-01",
              paidEmis: 5,
              status: "Overdue",
            };
            nextLoans.push(loan);
          }

          const classification = classifyBorrowerReason(reportedMessage);
          const agent = allocateBestAgent(customer.city, agents);
          const scoring = evaluateCaseScoring({
            customer,
            loan,
            dpd,
            brokenPromises: 0,
            paymentState: "Unpaid",
            classification,
            disputeActive: classification.reason === "Disputed Amount",
            hardshipActive: classification.reason === "Job Loss / Hardship",
          });
          const flexAssess = evaluateEmiFlexibility(customer, loan, scoring.repaymentScore);

          const newCaseId = `CASE-${101 + nextCases.length}`;
          nextCases.unshift({
            caseId: newCaseId,
            loanId,
            customerId: customer.id,
            dpd,
            overdueAmount,
            status:
              classification.reason === "Disputed Amount"
                ? "Dispute Hold"
                : classification.reason === "Job Loss / Hardship"
                  ? "Hardship Review"
                  : "Open",
            reportedMessage,
            classification,
            paymentState: "Unpaid",
            riskPriorityScore: scoring.riskPriorityScore,
            repaymentScore: scoring.repaymentScore,
            repaymentScoreFactors: scoring.repaymentScoreFactors,
            riskTier: scoring.riskTier,
            scoreFactors: scoring.scoreFactors,
            channel: scoring.channel,
            assignedAgentId: agent?.id,
            nextBestAction: classification.recommendedAction,
            managerDecision: "Pending Review",
            complaintActive: false,
            flexibility: {
              status: "None",
              category: flexAssess.category,
              requestedMonths: flexAssess.recommendedMonths,
              partialAmountNow: flexAssess.suggestedPartialPayNow,
              carriedForwardAmount: flexAssess.carriedForwardPerMonth,
              borrowerNote: "",
            },
            visits: [],
            communications: [],
            sourceSystem: "CSV Batch Import",
            lastUpdated: nowIso(),
          });
          added += 1;
        }

        if (added > 0) {
          setCustomers(nextCustomers);
          setLoans(nextLoans);
          setCases(nextCases);
          appendAudit({
            caseId: "BATCH-CSV",
            actor: role,
            role,
            source: "CSV Intake",
            action: `Imported ${added} overdue case(s); skipped ${skippedDuplicates.length} duplicate(s)`,
            beforeState: `${cases.length} cases`,
            afterState: `${nextCases.length} cases`,
            policyRule: "PS-INTAKE-DEDUP: 1 unique case per loan account",
          });
        }

        return { added, skippedDuplicates };
      },

      submitBorrowerReason: (caseId, message, utr) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;
        const classification = classifyBorrowerReason(message);
        const nextPaymentState: PaymentVerificationState =
          classification.reason === "Already Paid" || (utr && utr.trim().length > 4)
            ? "Initiated"
            : target.paymentState;

        const nextStatus: RecoveryCase["status"] =
          classification.reason === "Disputed Amount"
            ? "Dispute Hold"
            : classification.reason === "Job Loss / Hardship"
              ? "Hardship Review"
              : nextPaymentState === "Initiated"
                ? "Pending Payment Verification"
                : target.status;

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const updated: RecoveryCase = {
              ...c,
              reportedMessage: message,
              classification,
              paymentState: nextPaymentState,
              pendingUtr: utr?.trim() || c.pendingUtr,
              status: nextStatus,
              nextBestAction: classification.recommendedAction,
              disputeNote:
                classification.reason === "Disputed Amount" ? message : c.disputeNote,
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "AI Classifier",
          action: `Reason classified as '${classification.reason}' (${classification.confidence}% confidence)`,
          beforeState: target.classification.reason,
          afterState: classification.reason,
          modelVersion: MODEL_VERSION,
          confidence: classification.confidence,
          policyRule: classification.policyRule,
        });
      },

      simulatePaymentWebhook: (caseId, nextState, amount, utr, idempotencyKey) => {
        if (processedWebhookKeys.includes(idempotencyKey)) {
          appendAudit({
            caseId,
            actor: "Payment Gateway Webhook",
            role,
            source: "Payment Webhook",
            action: `Duplicate webhook ignored (idempotency key ${idempotencyKey})`,
            beforeState: cases.find((c) => c.caseId === caseId)?.paymentState ?? "Unknown",
            afterState: cases.find((c) => c.caseId === caseId)?.paymentState ?? "Unknown",
            policyRule: "POL-IDEMPOTENCY: Prevent duplicate payment posting",
          });
          return {
            accepted: false,
            message: `Duplicate webhook blocked by idempotency key (${idempotencyKey}). No duplicate posting occurred.`,
          };
        }

        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return { accepted: false, message: "Case not found." };

        setProcessedWebhookKeys((prev) => [...prev, idempotencyKey]);
        const confirmed = isLoanPaidConfirmed(nextState);

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const updated: RecoveryCase = {
              ...c,
              paymentState: nextState,
              pendingUtr: utr,
              pendingAmount: amount,
              status: confirmed
                ? "Resolved"
                : nextState === "Ambiguous"
                  ? "Pending Payment Verification"
                  : "Pending Payment Verification",
              nextBestAction: confirmed
                ? "Payment reconciled in Core LMS. Close recovery actions & issue receipt."
                : nextState === "Ambiguous"
                  ? "Amount/UTR mismatch flagged — route to Finance reconciliation queue."
                  : `Payment '${nextState}' — suppress reminders until settled & posted.`,
              promise: confirmed && c.promise ? { ...c.promise, status: "Kept" } : c.promise,
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        if (confirmed) {
          const loan = loans.find((l) => l.id === target.loanId);
          if (loan) {
            const paid = loan.paidEmis + 1;
            setLoans((prev) =>
              prev.map((l) =>
                l.id === loan.id
                  ? { ...l, paidEmis: paid, status: paid >= l.tenure ? "Closed" : "Active" }
                  : l,
              ),
            );
            setPayments((prev) => [
              { id: `P${9001 + prev.length}`, loanId: loan.id, amount, date: today(), mode: "UPI", utr, verified: true },
              ...prev,
            ]);
          }
        }

        appendAudit({
          caseId,
          actor: "Payment Gateway Webhook",
          role,
          source: "Payment Webhook",
          action: `Payment state -> ${nextState} (₹${amount.toLocaleString("en-IN")}, UTR ${utr})`,
          beforeState: target.paymentState,
          afterState: nextState,
          policyRule: confirmed ? "POL-PAYTRUTH-CONFIRMED" : "POL-PAYTRUTH-GATE",
        });

        return {
          accepted: true,
          message: confirmed
            ? `Payment ₹${amount.toLocaleString("en-IN")} reconciled! Loan updated & case resolved.`
            : `Webhook processed: state is now '${nextState}'. Reminders stay suppressed until final reconciliation.`,
        };
      },

      requestFlexibility: (caseId, partialAmountNow, requestedMonths, borrowerNote) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;
        const customer = customers.find((c) => c.id === target.customerId);
        const loan = loans.find((l) => l.id === target.loanId);
        if (!customer || !loan) return;

        const assessment = evaluateEmiFlexibility(customer, loan, target.repaymentScore, partialAmountNow);
        const carriedForward = Math.max(0, assessment.monthlyEmi - partialAmountNow);

        setCases((prev) =>
          prev.map((c) =>
            c.caseId === caseId
              ? {
                  ...c,
                  status: "Hardship Review",
                  flexibility: {
                    status: "Requested",
                    category: assessment.category,
                    requestedMonths,
                    partialAmountNow,
                    carriedForwardAmount: carriedForward,
                    borrowerNote,
                  },
                  nextBestAction: `Review ${assessment.category} request: pay ₹${partialAmountNow.toLocaleString("en-IN")} now, carry forward ₹${carriedForward.toLocaleString("en-IN")}`,
                  lastUpdated: nowIso(),
                }
              : c,
          ),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `Requested ${assessment.category} flexible EMI (₹${partialAmountNow.toLocaleString("en-IN")} now / ${requestedMonths}m)`,
          beforeState: target.flexibility.status,
          afterState: "Requested",
          policyRule: "POL-FLEX-APPROVAL-REQUIRED",
        });
      },

      reviewFlexibility: (caseId, approved, managerNote) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const updated: RecoveryCase = {
              ...c,
              status: approved ? "Flexibility Active" : "Open",
              managerDecision: approved ? "Approved" : "Overridden",
              flexibility: {
                ...c.flexibility,
                status: approved ? "Approved" : "Rejected",
                managerNote,
              },
              nextBestAction: approved
                ? `Approved ${c.flexibility.category}: collect ₹${c.flexibility.partialAmountNow.toLocaleString("en-IN")} partial EMI & track ${c.flexibility.requestedMonths}-month schedule`
                : "Flexibility rejected by Manager — continue standard compliant follow-up",
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `${approved ? "Approved" : "Rejected"} flexible EMI plan`,
          beforeState: target.flexibility.status,
          afterState: approved ? "Approved" : "Rejected",
          overrideReason: managerNote,
          policyRule: "POL-HUMAN-RESTRUCTURE",
        });
      },

      sendDigitalNudge: (caseId, channel, template) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return { allowed: false, reasons: ["Case not found"] };
        const check = checkEthicalGuardrail(target, simulatedHourIst, channel);

        const eventStatus = check.allowed ? "Sent" : "Blocked by Guardrail";
        const reasonOrRule = check.allowed ? `Allowed at ${String(simulatedHourIst).padStart(2, "0")}:00 IST` : check.blockedReasons.join(" | ");

        setCases((prev) =>
          prev.map((c) =>
            c.caseId === caseId
              ? {
                  ...c,
                  communications: [
                    {
                      id: `COM-${Date.now().toString().slice(-5)}`,
                      timestamp: nowIso(),
                      channel,
                      template,
                      status: eventStatus,
                      reasonOrRule,
                    },
                    ...c.communications,
                  ],
                  lastUpdated: nowIso(),
                }
              : c,
          ),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Guardrail Engine",
          action: `${check.allowed ? "Sent" : "BLOCKED"} ${channel} nudge (${template})`,
          beforeState: target.status,
          afterState: target.status,
          policyRule: check.allowed ? check.ruleRef : `BLOCKED: ${reasonOrRule}`,
        });

        return { allowed: check.allowed, reasons: check.blockedReasons };
      },

      logPromiseToPay: (caseId, promisedAmount, dueDate) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const updated: RecoveryCase = {
              ...c,
              status: c.status === "Open" ? "Promise Tracked" : c.status,
              promise: {
                id: `PTP-${Date.now().toString().slice(-4)}`,
                promisedAmount,
                dueDate,
                status: "Pending",
                createdAt: today(),
              },
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `Logged Promise-to-Pay ₹${promisedAmount.toLocaleString("en-IN")} due ${dueDate}`,
          beforeState: target.promise?.status ?? "None",
          afterState: "Pending",
          policyRule: "POL-PTP-TRACKER",
        });
      },

      markPromiseOutcome: (caseId, outcome) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target || !target.promise) return;

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId || !c.promise) return c;
            const updated: RecoveryCase = {
              ...c,
              promise: { ...c.promise, status: outcome },
              nextBestAction:
                outcome === "Broken"
                  ? "Promise broken — flagged for Manager escalation / Field review (no punitive auto-harassment)."
                  : "Promise kept — awaiting final payment reconciliation.",
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `Promise-to-Pay marked ${outcome}`,
          beforeState: target.promise.status,
          afterState: outcome,
          policyRule: outcome === "Broken" ? "POL-PTP-ESCALATE" : "POL-PTP-KEPT",
        });
      },

      approveOrOverrideAction: (caseId, decision, actionText, overrideReason) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;

        setCases((prev) =>
          prev.map((c) =>
            c.caseId === caseId
              ? {
                  ...c,
                  managerDecision: decision,
                  nextBestAction: actionText,
                  overrideReason: decision === "Overridden" ? overrideReason : undefined,
                  lastUpdated: nowIso(),
                }
              : c,
          ),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `${decision} recommended next action`,
          beforeState: target.nextBestAction,
          afterState: actionText,
          overrideReason,
          policyRule: "POL-HITL-GOVERNANCE",
        });
      },

      reassignAgent: (caseId, agentId, reason) => {
        const target = cases.find((c) => c.caseId === caseId);
        const newAgent = agents.find((a) => a.id === agentId);
        if (!target || !newAgent) return;

        setCases((prev) =>
          prev.map((c) =>
            c.caseId === caseId ? { ...c, assignedAgentId: agentId, lastUpdated: nowIso() } : c,
          ),
        );
        setAgents((prev) =>
          prev.map((a) => {
            if (a.id === target.assignedAgentId && a.activeLoad > 0) return { ...a, activeLoad: a.activeLoad - 1 };
            if (a.id === agentId) return { ...a, activeLoad: a.activeLoad + 1 };
            return a;
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `Reassigned case to ${newAgent.name} (${newAgent.city})`,
          beforeState: target.assignedAgentId ?? "Unassigned",
          afterState: agentId,
          overrideReason: reason,
          policyRule: "POL-ALLOC-WORKLOAD",
        });
      },

      logFieldVisit: (caseId, agentId, outcome, notes, repeatReason, collectedAmount) => {
        const agent = agents.find((a) => a.id === agentId);
        const agentName = agent?.name ?? agentId;
        const idempotencyKey = `OFF-${caseId}-${Date.now()}`;

        if (isOffline) {
          const item: OfflineSyncItem = {
            id: `Q-${offlineQueue.length + 1}`,
            caseId,
            agentId,
            agentName,
            timestamp: nowIso(),
            outcome,
            notes,
            repeatReason,
            collectedAmount,
            idempotencyKey,
          };
          setOfflineQueue((prev) => [item, ...prev]);
          return {
            queuedOffline: true,
            message: "Saved to encrypted Offline Sync Queue. Will sync idempotently when online.",
          };
        }

        const visit: FieldVisit = {
          id: `VST-${Date.now().toString().slice(-4)}`,
          agentId,
          agentName,
          timestamp: nowIso(),
          outcome,
          notes,
          repeatReason,
        };

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const nextPayState: PaymentVerificationState =
              outcome === "Contacted - Payment Collected" ? "Provider Confirmed" : c.paymentState;
            const nextStatus: RecoveryCase["status"] =
              outcome === "Dispute Raised"
                ? "Dispute Hold"
                : outcome === "Contacted - Payment Collected"
                  ? "Pending Payment Verification"
                  : c.status;

            const updated: RecoveryCase = {
              ...c,
              visits: [visit, ...c.visits],
              paymentState: nextPayState,
              pendingAmount: collectedAmount ?? c.pendingAmount,
              status: nextStatus,
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: agentName,
          role: "Field Agent",
          source: "Portal",
          action: `Field visit logged: ${outcome}`,
          beforeState: cases.find((c) => c.caseId === caseId)?.status ?? "Open",
          afterState: outcome,
          policyRule: repeatReason ? `Repeat visit justified: ${repeatReason}` : "POL-FIELD-VISIT",
        });

        return { queuedOffline: false, message: "Field visit synced directly to shared case record." };
      },

      syncOfflineQueue: () => {
        if (offlineQueue.length === 0) return 0;
        const count = offlineQueue.length;

        setCases((prev) =>
          prev.map((c) => {
            const matching = offlineQueue.filter((q) => q.caseId === c.caseId);
            if (matching.length === 0) return c;
            const newVisits: FieldVisit[] = matching.map((m) => ({
              id: `VST-${m.id}`,
              agentId: m.agentId,
              agentName: m.agentName,
              timestamp: m.timestamp,
              outcome: m.outcome,
              notes: m.notes,
              repeatReason: m.repeatReason,
              syncedFromOffline: true,
            }));
            const hasCollection = matching.some((m) => m.outcome === "Contacted - Payment Collected");
            const updated: RecoveryCase = {
              ...c,
              visits: [...newVisits, ...c.visits],
              paymentState: hasCollection ? "Provider Confirmed" : c.paymentState,
              status: hasCollection ? "Pending Payment Verification" : c.status,
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        for (const item of offlineQueue) {
          appendAudit({
            caseId: item.caseId,
            actor: item.agentName,
            role: "Field Agent",
            source: "Offline Sync",
            action: `Synced offline visit (${item.outcome})`,
            beforeState: "Offline Queue",
            afterState: "Shared Case Timeline",
            policyRule: `Idempotent Sync (${item.idempotencyKey})`,
          });
        }

        setOfflineQueue([]);
        return count;
      },

      raiseDisputeOrComplaint: (caseId, kind, details, evidence) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const updated: RecoveryCase = {
              ...c,
              status: kind === "Dispute" ? "Dispute Hold" : c.status,
              disputeNote: kind === "Dispute" ? details : c.disputeNote,
              disputeEvidence: evidence ?? c.disputeEvidence,
              complaintActive: kind === "Complaint" ? true : c.complaintActive,
              nextBestAction:
                kind === "Dispute"
                  ? "Dispute Hold active — routed to Finance/Grievance human review"
                  : "Complaint escalation active — outbound automation blocked",
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `Raised ${kind}: ${details}`,
          beforeState: target.status,
          afterState: kind === "Dispute" ? "Dispute Hold" : "Complaint Escalated",
          policyRule: "POL-GRIEVANCE-HOLD",
        });
      },

      resolveDispute: (caseId, resolution) => {
        const target = cases.find((c) => c.caseId === caseId);
        if (!target) return;

        setCases((prev) =>
          prev.map((c) => {
            if (c.caseId !== caseId) return c;
            const updated: RecoveryCase = {
              ...c,
              status: "Open",
              complaintActive: false,
              disputeNote: `${c.disputeNote ?? ""} | Resolved: ${resolution}`,
              nextBestAction: `Dispute resolved (${resolution}) — resume standard compliant schedule`,
            };
            return recomputeCaseMetrics(updated, customers, loans);
          }),
        );

        appendAudit({
          caseId,
          actor: role,
          role,
          source: "Portal",
          action: `Resolved dispute / complaint: ${resolution}`,
          beforeState: target.status,
          afterState: "Open",
          policyRule: "POL-DISPUTE-RESOLVED",
        });
      },
    }),
    [role, unmaskPii, simulatedHourIst, isOffline, customers, loans, payments, cases, agents, auditLog, offlineQueue, processedWebhookKeys],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useLoanStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useLoanStore outside provider");
  return s;
}
