import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  Brain,
  Check,
  FileSpreadsheet,
  Lock,
  MessageSquare,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Webhook,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { EmiScorePill, EmiScoreSpotlight } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { inr, inrShort, outstanding } from "@/lib/loan-data";
import {
  checkEthicalGuardrail,
  evaluateEmiFlexibility,
  isLoanPaidConfirmed,
  maskPii,
  type PaymentVerificationState,
} from "@/lib/recovery-engine";

export const Route = createFileRoute("/cases")({
  validateSearch: (search: Record<string, unknown>): { caseId?: string | undefined } => ({
    caseId: typeof search["caseId"] === "string" ? search["caseId"] : undefined,
  }),
  head: () => ({ meta: [{ title: "Recovery Cases — Recover-IQ" }] }),
  component: RecoveryCasesPage,
});

const SAMPLE_CSV = `loanId,customerName,city,overdueAmount,dpd,reportedReason
LN-24003,Amit Patel,Ahmedabad,55834,14,Duplicate test: already active case
LN-26901,Ananya Kulkarni,Pune,14500,11,My salary is delayed till 18th due to client billing
LN-26902,Imran Shaikh,Mumbai,9800,7,Already paid via UPI UTR 556677889900 yesterday`;

const PAYMENT_STAGES: PaymentVerificationState[] = [
  "Unpaid",
  "Initiated",
  "Provider Confirmed",
  "Settled",
  "Posted & Reconciled",
];

function RecoveryCasesPage() {
  const { caseId: initialCaseId } = Route.useSearch();
  const {
    role,
    unmaskPii,
    simulatedHourIst,
    customers,
    loans,
    cases,
    agents,
    auditLog,
    intakeCasesFromCsv,
    submitBorrowerReason,
    simulatePaymentWebhook,
    reviewFlexibility,
    sendDigitalNudge,
    logPromiseToPay,
    markPromiseOutcome,
    approveOrOverrideAction,
    reassignAgent,
    raiseDisputeOrComplaint,
    resolveDispute,
  } = useLoanStore();

  const sortedCases = [...cases].sort((a, b) => b.riskPriorityScore - a.riskPriorityScore);
  const [selectedId, setSelectedId] = useState<string>(initialCaseId ?? sortedCases[0]?.caseId ?? "");
  const [searchText, setSearchText] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("All");
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);

  const [reasonDraft, setReasonDraft] = useState("");
  const [utrDraft, setUtrDraft] = useState("");
  const [overrideText, setOverrideText] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [flexNote, setFlexNote] = useState("Verified income profile & repayment history per policy.");
  const [ptpAmount, setPtpAmount] = useState("");
  const [ptpDate, setPtpDate] = useState("2026-12-18");
  const [disputeNote, setDisputeNote] = useState("");
  const [nudgeChannel, setNudgeChannel] = useState<"SMS" | "WhatsApp" | "Email">("WhatsApp");

  useEffect(() => {
    if (initialCaseId && cases.some((c) => c.caseId === initialCaseId)) {
      setSelectedId(initialCaseId);
    }
  }, [initialCaseId, cases]);

  const filtered = sortedCases.filter((c) => {
    const cust = customers.find((x) => x.id === c.customerId);
    const matchesText = `${c.caseId} ${c.loanId} ${cust?.name ?? ""} ${c.classification.reason} ${c.status}`
      .toLowerCase()
      .includes(searchText.toLowerCase());
    const matchesTier = tierFilter === "All" || c.riskTier === tierFilter || c.status === tierFilter;
    return matchesText && matchesTier;
  });

  const activeCase = cases.find((c) => c.caseId === selectedId) ?? filtered[0] ?? sortedCases[0];
  const customer = activeCase ? customers.find((c) => c.id === activeCase.customerId) : undefined;
  const loan = activeCase ? loans.find((l) => l.id === activeCase.loanId) : undefined;
  const assignedAgent = activeCase ? agents.find((a) => a.id === activeCase.assignedAgentId) : undefined;
  const flexAssessment =
    activeCase && customer && loan
      ? evaluateEmiFlexibility(customer, loan, activeCase.repaymentScore, activeCase.flexibility.partialAmountNow)
      : undefined;
  const guardrailPreview = activeCase ? checkEthicalGuardrail(activeCase, simulatedHourIst, nudgeChannel) : undefined;
  const caseAudit = activeCase ? auditLog.filter((a) => a.caseId === activeCase.caseId) : [];

  const handleCsvImport = () => {
    const res = intakeCasesFromCsv(csvText);
    toast.success(`Imported ${res.added} new case(s). Skipped ${res.skippedDuplicates.length} duplicate(s).`);
    if (res.skippedDuplicates.length > 0) {
      toast.info(`Deduplicated already-open loan(s): ${res.skippedDuplicates.join(", ")}`);
    }
    setCsvOpen(false);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Unified Recovery Case Workspace"
        subtitle="1 unique case per overdue account · Explainable scoring · Payment-truth gate · Human approvals"
        action={
          <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <FileSpreadsheet className="mr-1.5 size-4" />
                CSV Intake & Dedup
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle>Batch Overdue Case Intake (CSV)</DialogTitle>
              </DialogHeader>
              <p className="text-xs text-muted-foreground">
                Enforces <strong>1 case per overdue loan account</strong>. Any loan ID with an already-open case (like <code className="font-mono">LN-24003</code>) is automatically deduplicated.
              </p>
              <Textarea rows={6} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="font-mono text-xs" />
              <DialogFooter>
                <Button variant="outline" onClick={() => setCsvText(SAMPLE_CSV)}>
                  Reset Sample
                </Button>
                <Button onClick={handleCsvImport}>Import & Deduplicate</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Queue */}
        <Card className="lg:col-span-4">
          <CardHeader className="space-y-3 pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Priority Queue ({filtered.length})</CardTitle>
              <Select value={tierFilter} onValueChange={setTierFilter}>
                <SelectTrigger className="h-7 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Cases</SelectItem>
                  <SelectItem value="High">High Risk</SelectItem>
                  <SelectItem value="Medium">Medium Risk</SelectItem>
                  <SelectItem value="Low">Low Risk</SelectItem>
                  <SelectItem value="Dispute Hold">Dispute Hold</SelectItem>
                  <SelectItem value="Pending Payment Verification">Pending Payment</SelectItem>
                  <SelectItem value="Hardship Review">Hardship Review</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search borrower, loan ID, reason..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>
          </CardHeader>
          <CardContent className="max-h-[72vh] space-y-2 overflow-y-auto px-3 pb-3">
            {filtered.map((c) => {
              const cust = customers.find((x) => x.id === c.customerId);
              const isSelected = c.caseId === activeCase?.caseId;
              return (
                <button
                  key={c.caseId}
                  type="button"
                  onClick={() => setSelectedId(c.caseId)}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    isSelected ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground">{c.caseId}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="mt-1 font-medium text-sm text-foreground">{cust?.name ?? c.customerId}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.loanId} · {inr(c.overdueAmount)} due · {c.dpd} DPD
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2 text-[11px]">
                    <span className="font-medium text-foreground">
                      {c.classification.reason} ({c.classification.confidence}%)
                    </span>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-700 border border-sky-200">
                        EMI {c.repaymentScore}/900
                      </span>
                      <span className="text-muted-foreground">
                        Risk {c.riskPriorityScore}/100
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Right Case Detail */}
        <div className="space-y-4 lg:col-span-8">
          {!activeCase || !customer || !loan ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                Select a recovery case from the queue to inspect AI reasoning, payment truth, and controls.
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold">{activeCase.caseId}</span>
                        <StatusBadge status={activeCase.status} />
                        <StatusBadge status={activeCase.channel} />
                        <StatusBadge status={activeCase.riskTier} />
                      </div>
                      <h2 className="mt-2 font-display text-2xl text-foreground">{customer.name}</h2>
                      <p className="text-xs text-muted-foreground">
                        {loan.id} ({loan.type}) · {customer.city} · Phone: {maskPii(customer.phone, "phone", role, unmaskPii)} · PAN: {maskPii(customer.pan, "pan", role, unmaskPii)}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted p-3 text-center">
                      <div>
                        <p className="text-[11px] text-muted-foreground">Priority</p>
                        <p className="font-display text-lg font-semibold">{activeCase.riskPriorityScore}/100</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">EMI Credit</p>
                        <div className="mt-1 flex justify-center">
                          <EmiScorePill
                            score={activeCase.repaymentScore}
                            factors={activeCase.repaymentScoreFactors}
                            sourceLabel={activeCase.caseId}
                          />
                        </div>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Overdue EMI</p>
                        <p className="font-display text-lg font-semibold">{inrShort(activeCase.overdueAmount)}</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Tabs defaultValue="reasoning">
                <TabsList className="flex flex-wrap h-auto gap-1">
                  <TabsTrigger value="reasoning">AI Reason & Explainability</TabsTrigger>
                  <TabsTrigger value="payment">Payment-Truth Gate</TabsTrigger>
                  <TabsTrigger value="flexibility">Cat A/B EMI Flexibility</TabsTrigger>
                  <TabsTrigger value="actions">Actions, Nudges & PTP</TabsTrigger>
                  <TabsTrigger value="audit">Timeline & Audit ({caseAudit.length})</TabsTrigger>
                </TabsList>

                {/* TAB 1: AI Reason & Explainability */}
                <TabsContent value="reasoning" className="mt-4 space-y-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Brain className="size-4 text-primary" />
                        Borrower Situation Intelligence (Reported vs Verified)
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Borrower-Reported Statement ({activeCase.classification.isVerified ? "Verified" : "Unverified Self-Report"})
                          </span>
                          <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                            {activeCase.classification.reason} · {activeCase.classification.confidence}% confidence
                          </span>
                        </div>
                        <p className="mt-2 italic text-foreground">“{activeCase.reportedMessage}”</p>
                        <div className="mt-2 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                          <p>
                            <strong>Evidence phrase:</strong> “{activeCase.classification.evidencePhrase}”
                          </p>
                          <p>
                            <strong>Human review required:</strong>{" "}
                            {activeCase.classification.requiresHumanReview ? "Yes (Mandatory Gate)" : "No (Policy-eligible)"}
                          </p>
                        </div>
                        <p className="mt-2 rounded bg-background px-2.5 py-1.5 text-xs text-muted-foreground">
                          <strong>Policy Rule:</strong> {activeCase.classification.policyRule}
                        </p>
                      </div>

                      <div className="space-y-2 rounded-lg border p-3">
                        <Label className="text-xs font-semibold">Live Reason Classifier Test (Enter Borrower Message)</Label>
                        <div className="grid gap-2 sm:grid-cols-4">
                          <Input
                            placeholder="e.g. Salary delayed till 20th / Already paid UTR 991122..."
                            value={reasonDraft}
                            onChange={(e) => setReasonDraft(e.target.value)}
                            className="sm:col-span-3"
                          />
                          <Input
                            placeholder="Optional UTR ref"
                            value={utrDraft}
                            onChange={(e) => setUtrDraft(e.target.value)}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={!reasonDraft.trim()}
                            onClick={() => {
                              submitBorrowerReason(activeCase.caseId, reasonDraft, utrDraft);
                              toast.success("Borrower statement classified & case priority recalculated.");
                              setReasonDraft("");
                              setUtrDraft("");
                            }}
                          >
                            <Sparkles className="mr-1.5 size-3.5" />
                            Classify & Update Case
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setReasonDraft("Already paid via UPI yesterday UTR 998877665544, balance not updated.")}
                          >
                            Preset: Already Paid
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setReasonDraft("Late penalty charged twice, outstanding amount is wrong.")}
                          >
                            Preset: Dispute
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">Explainable Priority Score Breakdown (SHAP-Style Factors)</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {activeCase.scoreFactors.map((f) => (
                        <div key={f.label} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-foreground">{f.label}</span>
                            <span className={`font-mono font-semibold ${f.impact >= 0 ? "text-destructive" : "text-success"}`}>
                              {f.impact >= 0 ? `+${f.impact}` : f.impact} pts
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full ${f.impact >= 0 ? "bg-destructive/75" : "bg-success/80"}`}
                              style={{ width: `${Math.min(100, Math.abs(f.impact) * 2.5)}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-muted-foreground">{f.detail}</p>
                        </div>
                      ))}
                      <p className="border-t pt-2 text-[11px] text-muted-foreground">
                        AI Risk Control: Scoring strictly uses DPD, exposure, repayment history, verified payment state, and holds — never protected personal characteristics.
                      </p>
                    </CardContent>
                  </Card>

                  {flexAssessment && (
                    <EmiScoreSpotlight
                      score={activeCase.repaymentScore}
                      factors={activeCase.repaymentScoreFactors}
                      thresholdRequired={flexAssessment.thresholdRequired}
                      categoryLabel={flexAssessment.category}
                    />
                  )}
                </TabsContent>

                {/* TAB 2: Payment-Truth Gate */}
                <TabsContent value="payment" className="mt-4 space-y-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Webhook className="size-4 text-primary" />
                        Payment-Truth Gate & Idempotent Webhook Simulator
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {PAYMENT_STAGES.map((st) => {
                          const current = activeCase.paymentState === st;
                          return (
                            <div
                              key={st}
                              className={`rounded-md border p-2.5 text-center text-xs ${
                                current ? "border-primary bg-primary/10 font-semibold text-primary" : "bg-muted/30 text-muted-foreground"
                              }`}
                            >
                              {st}
                            </div>
                          );
                        })}
                      </div>

                      <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                        <p>
                          <strong>Current Payment State:</strong> <StatusBadge status={activeCase.paymentState} />
                        </p>
                        <p>
                          <strong>Tracked UTR / Reference:</strong>{" "}
                          <span className="font-mono">{activeCase.pendingUtr ?? "None submitted"}</span>
                        </p>
                        <p>
                          <strong>Loan Closure Gate:</strong>{" "}
                          {isLoanPaidConfirmed(activeCase.paymentState)
                            ? "Confirmed Reconciled — Loan EMI updated & case resolved."
                            : "Locked — Case CANNOT be marked Paid/Closed until state reaches 'Posted & Reconciled'."}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(["Provider Confirmed", "Settled", "Posted & Reconciled", "Ambiguous"] as PaymentVerificationState[]).map((stage) => (
                          <Button
                            key={stage}
                            size="sm"
                            variant={stage === "Posted & Reconciled" ? "default" : "outline"}
                            onClick={() => {
                              const utr = activeCase.pendingUtr ?? `UTR${Date.now().toString().slice(-8)}`;
                              const amt = activeCase.pendingAmount ?? activeCase.overdueAmount;
                              const key = `WHK-${activeCase.caseId}-${stage}-${utr}`;
                              const res = simulatePaymentWebhook(activeCase.caseId, stage, amt, utr, key);
                              if (res.accepted) toast.success(res.message);
                              else toast.warning(res.message);
                            }}
                          >
                            Simulate: {stage}
                          </Button>
                        ))}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            const res = simulatePaymentWebhook(
                              activeCase.caseId,
                              "Provider Confirmed",
                              activeCase.pendingAmount ?? activeCase.overdueAmount,
                              activeCase.pendingUtr ?? "432198765432",
                              "WHK-SEED-432198765432-PROV",
                            );
                            toast.info(res.message);
                          }}
                        >
                          <Lock className="mr-1.5 size-3.5" />
                          Test Duplicate Webhook
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* TAB 3: Cat A/B Flexibility */}
                <TabsContent value="flexibility" className="mt-4 space-y-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <ShieldCheck className="size-4 text-primary" />
                        Intelligent EMI Flexibility Evaluator (Category A & Category B)
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {flexAssessment && (
                        <EmiScoreSpotlight
                          score={activeCase.repaymentScore}
                          factors={activeCase.repaymentScoreFactors}
                          thresholdRequired={flexAssessment.thresholdRequired}
                          categoryLabel={flexAssessment.category}
                        />
                      )}
                      {flexAssessment && (
                        <div className="grid gap-3 rounded-lg border bg-muted/40 p-4 text-xs sm:grid-cols-2">
                          <div>
                            <p className="text-muted-foreground">Borrower Category</p>
                            <p className="mt-0.5 text-sm font-semibold">{flexAssessment.category}</p>
                            <p className="mt-1 text-muted-foreground">
                              Annual Income: {inr(customer.income * 12)} · Remaining Principal: {inrShort(outstanding(loan))}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Eligibility & Score Threshold</p>
                            <p className="mt-0.5 text-sm font-semibold">
                              {flexAssessment.repaymentScore} / {flexAssessment.thresholdRequired} required —{" "}
                              <span className={flexAssessment.eligible ? "text-success" : "text-destructive"}>
                                {flexAssessment.eligible ? "Eligible" : "Needs Manual Exception"}
                              </span>
                            </p>
                            <p className="mt-1 text-muted-foreground">
                              Plan Status: <StatusBadge status={activeCase.flexibility.status} />
                            </p>
                          </div>
                          <div className="sm:col-span-2 rounded bg-background p-3">
                            <p className="font-medium text-foreground">{flexAssessment.policyNote}</p>
                            <p className="mt-1 text-muted-foreground">
                              Illustrative Schedule: Monthly EMI {inr(flexAssessment.monthlyEmi)} · Pay Now {inr(activeCase.flexibility.partialAmountNow)} · Carried Forward {inr(activeCase.flexibility.carriedForwardAmount)} over {activeCase.flexibility.requestedMonths} months.
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 rounded-lg border p-3">
                        <Label className="text-xs font-semibold">Collection Manager Approval (Human-in-the-Loop)</Label>
                        <Input
                          value={flexNote}
                          onChange={(e) => setFlexNote(e.target.value)}
                          placeholder="Manager rationale / approved deferment terms"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            disabled={role !== "Collection Manager" && role !== "Bank Administrator"}
                            onClick={() => {
                              reviewFlexibility(activeCase.caseId, true, flexNote);
                              toast.success("Flexible EMI arrangement approved & logged.");
                            }}
                          >
                            <Check className="mr-1.5 size-3.5" />
                            Approve Flexibility Plan
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={role !== "Collection Manager" && role !== "Bank Administrator"}
                            onClick={() => {
                              reviewFlexibility(activeCase.caseId, false, flexNote);
                              toast.info("Flexibility request rejected & logged.");
                            }}
                          >
                            <X className="mr-1.5 size-3.5" />
                            Reject Request
                          </Button>
                        </div>
                        {role !== "Collection Manager" && role !== "Bank Administrator" && (
                          <p className="text-[11px] text-muted-foreground">
                            Switch role to Collection Manager or Bank Administrator to approve restructuring.
                          </p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* TAB 4: Actions, Nudges & PTP */}
                <TabsContent value="actions" className="mt-4 space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    {/* Ethical Digital Nudge */}
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-base">
                          <MessageSquare className="size-4 text-primary" />
                          Ethical Digital Nudge Center
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-xs">
                        <div className="flex items-center gap-2">
                          <Select value={nudgeChannel} onValueChange={(v) => setNudgeChannel(v as typeof nudgeChannel)}>
                            <SelectTrigger className="h-8 w-36">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="WhatsApp">WhatsApp</SelectItem>
                              <SelectItem value="SMS">SMS</SelectItem>
                              <SelectItem value="Email">Email</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            onClick={() => {
                              const res = sendDigitalNudge(activeCase.caseId, nudgeChannel, "Approved Empathetic Payment Link");
                              if (res.allowed) toast.success(`${nudgeChannel} nudge sent compliantly.`);
                              else toast.error(`Blocked by Guardrail: ${res.reasons[0]}`);
                            }}
                          >
                            <Send className="mr-1.5 size-3.5" />
                            Send Nudge
                          </Button>
                        </div>
                        {guardrailPreview && (
                          <div
                            className={`rounded-md border p-2.5 ${
                              guardrailPreview.allowed
                                ? "border-success/30 bg-success/10 text-success"
                                : "border-destructive/30 bg-destructive/10 text-destructive"
                            }`}
                          >
                            {guardrailPreview.allowed ? (
                              <p>Guardrail Check Passed ({String(simulatedHourIst).padStart(2, "0")}:00 IST, no active holds).</p>
                            ) : (
                              <ul className="list-disc pl-4 space-y-0.5">
                                {guardrailPreview.blockedReasons.map((r) => (
                                  <li key={r}>{r}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Promise-to-Pay Tracker */}
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base">Promise-to-Pay (PTP) Tracker</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-xs">
                        {activeCase.promise ? (
                          <div className="rounded-md border bg-muted/40 p-2.5">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold">
                                {inr(activeCase.promise.promisedAmount)} by {activeCase.promise.dueDate}
                              </span>
                              <StatusBadge status={activeCase.promise.status} />
                            </div>
                            {activeCase.promise.status === "Pending" && (
                              <div className="mt-2 flex gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    markPromiseOutcome(activeCase.caseId, "Kept");
                                    toast.success("PTP marked Kept.");
                                  }}
                                >
                                  Mark Kept
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs text-destructive"
                                  onClick={() => {
                                    markPromiseOutcome(activeCase.caseId, "Broken");
                                    toast.warning("Broken PTP flagged for Manager review.");
                                  }}
                                >
                                  Flag Broken
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-muted-foreground">No active Promise-to-Pay recorded.</p>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            type="number"
                            placeholder={String(activeCase.overdueAmount)}
                            value={ptpAmount}
                            onChange={(e) => setPtpAmount(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Input type="date" value={ptpDate} onChange={(e) => setPtpDate(e.target.value)} className="h-8 text-xs" />
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            logPromiseToPay(activeCase.caseId, Number(ptpAmount) || activeCase.overdueAmount, ptpDate);
                            toast.success("Promise-to-Pay recorded.");
                          }}
                        >
                          Record New PTP
                        </Button>
                      </CardContent>
                    </Card>

                    {/* Manager Approve / Override & Agent Allocation */}
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-base">
                          <UserCheck className="size-4 text-primary" />
                          Human Decision & Agent Allocation
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-xs">
                        <p className="rounded bg-muted p-2">
                          <strong>Recommended Action:</strong> {activeCase.nextBestAction}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            onClick={() => {
                              approveOrOverrideAction(activeCase.caseId, "Approved", activeCase.nextBestAction);
                              toast.success("AI recommendation approved.");
                            }}
                          >
                            Approve Action
                          </Button>
                        </div>
                        <div className="space-y-1.5 border-t pt-2">
                          <Label className="text-xs">Override Recommendation (Closed-Loop Learning)</Label>
                          <Input
                            placeholder="New action..."
                            value={overrideText}
                            onChange={(e) => setOverrideText(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Input
                            placeholder="Mandatory override reason..."
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!overrideText.trim() || !overrideReason.trim()}
                            onClick={() => {
                              approveOrOverrideAction(activeCase.caseId, "Overridden", overrideText, overrideReason);
                              toast.info("Override recorded in audit trail & learning loop.");
                              setOverrideText("");
                              setOverrideReason("");
                            }}
                          >
                            Submit Override
                          </Button>
                        </div>

                        <div className="space-y-1 border-t pt-2">
                          <Label className="text-xs">Assigned Field Agent ({assignedAgent?.name ?? "Unassigned"})</Label>
                          <Select
                            value={activeCase.assignedAgentId ?? ""}
                            onValueChange={(id) => {
                              reassignAgent(activeCase.caseId, id, "Workload & territory balancing");
                              toast.success("Field agent reassigned.");
                            }}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="Assign field agent" />
                            </SelectTrigger>
                            <SelectContent>
                              {agents.map((a) => (
                                <SelectItem key={a.id} value={a.id}>
                                  {a.name} ({a.city} · Load {a.activeLoad}/{a.maxCapacity})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Dispute & Grievance Hold */}
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-base">
                          <Scale className="size-4 text-primary" />
                          Dispute & Grievance Hold Controls
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-xs">
                        {activeCase.status === "Dispute Hold" || activeCase.complaintActive ? (
                          <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                            <p className="font-semibold text-destructive">Active Hold: {activeCase.disputeNote ?? "Complaint Escalation"}</p>
                            {activeCase.disputeEvidence && (
                              <p className="text-muted-foreground">Evidence: {activeCase.disputeEvidence}</p>
                            )}
                            <Button
                              size="sm"
                              onClick={() => {
                                resolveDispute(activeCase.caseId, "Fee adjustment verified by Finance team");
                                toast.success("Dispute resolved & audit trail updated.");
                              }}
                            >
                              Resolve Dispute & Lift Hold
                            </Button>
                          </div>
                        ) : (
                          <>
                            <Input
                              placeholder="Dispute / complaint details..."
                              value={disputeNote}
                              onChange={(e) => setDisputeNote(e.target.value)}
                              className="h-8 text-xs"
                            />
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={!disputeNote.trim()}
                                onClick={() => {
                                  raiseDisputeOrComplaint(activeCase.caseId, "Dispute", disputeNote, "Borrower Portal Attachment");
                                  toast.warning("Dispute Hold placed — collection paused.");
                                  setDisputeNote("");
                                }}
                              >
                                <AlertCircle className="mr-1.5 size-3.5" />
                                Place Dispute Hold
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!disputeNote.trim()}
                                onClick={() => {
                                  raiseDisputeOrComplaint(activeCase.caseId, "Complaint", disputeNote);
                                  toast.warning("Complaint linked & outreach restricted.");
                                  setDisputeNote("");
                                }}
                              >
                                Log Complaint
                              </Button>
                            </div>
                          </>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                </TabsContent>

                {/* TAB 5: Unified Timeline & Audit */}
                <TabsContent value="audit" className="mt-4 space-y-4">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <ShieldCheck className="size-4 text-primary" />
                        Immutable Case Audit Trail & Field/Comms Timeline
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs">
                      {activeCase.communications.length > 0 && (
                        <div>
                          <p className="mb-1.5 font-semibold text-foreground">Communications</p>
                          <div className="space-y-1.5">
                            {activeCase.communications.map((cm) => (
                              <div key={cm.id} className="flex items-center justify-between rounded border p-2">
                                <span>
                                  <strong>{cm.channel}</strong> · {cm.template} ({cm.reasonOrRule})
                                </span>
                                <StatusBadge status={cm.status === "Sent" ? "Active" : "Dispute Hold"} />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeCase.visits.length > 0 && (
                        <div>
                          <p className="mb-1.5 font-semibold text-foreground">Field Visits</p>
                          <div className="space-y-1.5">
                            {activeCase.visits.map((v) => (
                              <div key={v.id} className="rounded border p-2">
                                <div className="flex justify-between">
                                  <strong>{v.agentName} — {v.outcome}</strong>
                                  <span className="text-muted-foreground">{v.timestamp}</span>
                                </div>
                                <p className="mt-0.5 text-muted-foreground">{v.notes}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div>
                        <p className="mb-1.5 font-semibold text-foreground">Audit Events</p>
                        <div className="divide-y rounded border">
                          {caseAudit.length === 0 && (
                            <p className="p-3 text-muted-foreground">No new mutations logged for this case yet.</p>
                          )}
                          {caseAudit.map((ev) => (
                            <div key={ev.id} className="p-2.5 space-y-0.5">
                              <div className="flex justify-between">
                                <span className="font-semibold">{ev.action}</span>
                                <span className="font-mono text-muted-foreground">{ev.timestamp}</span>
                              </div>
                              <p className="text-muted-foreground">
                                Actor: {ev.actor} ({ev.role}) · Source: {ev.source} · {ev.beforeState} → {ev.afterState}
                              </p>
                              {(ev.policyRule || ev.overrideReason) && (
                                <p className="text-[11px] text-primary">
                                  {ev.policyRule} {ev.overrideReason ? `· Reason: ${ev.overrideReason}` : ""}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
