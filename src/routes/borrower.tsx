import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { CalendarClock, CheckCircle2, CreditCard, MessageSquareText, Scale, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { EmiScorePill, EmiScoreSpotlight } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { inr, inrShort, outstanding } from "@/lib/loan-data";
import { evaluateEmiFlexibility } from "@/lib/recovery-engine";

export const Route = createFileRoute("/borrower")({
  head: () => ({ meta: [{ title: "Borrower Portal — Recover-IQ" }] }),
  component: BorrowerPortal,
});

function BorrowerPortal() {
  const {
    cases,
    customers,
    loans,
    submitBorrowerReason,
    requestFlexibility,
    simulatePaymentWebhook,
    raiseDisputeOrComplaint,
  } = useLoanStore();

  const [selectedCaseId, setSelectedCaseId] = useState(cases[0]?.caseId ?? "CASE-101");
  const activeCase = cases.find((c) => c.caseId === selectedCaseId) ?? cases[0];
  const customer = activeCase ? customers.find((c) => c.id === activeCase.customerId) : undefined;
  const loan = activeCase ? loans.find((l) => l.id === activeCase.loanId) : undefined;

  const [situationText, setSituationText] = useState("");
  const [utrInput, setUtrInput] = useState("");
  const [partialAmt, setPartialAmt] = useState("2000");
  const [months, setMonths] = useState("6");
  const [flexReason, setFlexReason] = useState("Temporary monthly cashflow constraint; requesting structured EMI flexibility.");
  const [disputeMsg, setDisputeMsg] = useState("");

  if (!activeCase || !customer || !loan) {
    return null;
  }

  const flexAssess = evaluateEmiFlexibility(
    customer,
    loan,
    activeCase.repaymentScore,
    Number(partialAmt) || undefined,
  );
  const partialNowNum = Math.min(activeCase.overdueAmount, Math.max(0, Number(partialAmt) || 0));
  const carriedForward = Math.max(0, activeCase.overdueAmount - partialNowNum);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Borrower Self-Serve Portal"
        subtitle="Transparent EMI status · Share your situation · Request flexible EMI · Submit verified payment reference"
        action={
          <Select value={activeCase.caseId} onValueChange={setSelectedCaseId}>
            <SelectTrigger className="h-9 w-72 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {cases.map((c) => {
                const cust = customers.find((x) => x.id === c.customerId);
                return (
                  <SelectItem key={c.caseId} value={c.caseId}>
                    {cust?.name ?? c.customerId} — {c.loanId} ({c.classification.reason})
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        }
      />

      {/* Account Summary */}
      <Card>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Borrower & Loan</p>
            <p className="mt-1 font-semibold">{customer.name}</p>
            <p className="text-xs text-muted-foreground">
              {loan.id} · {loan.type} Loan
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Current EMI Due</p>
            <p className="mt-1 font-display text-2xl">{inr(activeCase.overdueAmount)}</p>
            <p className="text-xs text-muted-foreground">
              Remaining Principal: {inrShort(outstanding(loan))}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Case & Payment Status</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <StatusBadge status={activeCase.status} />
              <StatusBadge status={activeCase.paymentState} />
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">EMI Credit Score & Flexibility</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <EmiScorePill
                score={activeCase.repaymentScore}
                factors={activeCase.repaymentScoreFactors}
                sourceLabel={activeCase.caseId}
              />
              <StatusBadge status={activeCase.flexibility.status} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Share Situation or Already Paid UTR */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquareText className="size-4 text-primary" />
              Tell Us Why Your EMI Was Missed (Or Share UTR)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-md bg-muted/60 p-3">
              <p className="text-muted-foreground">Last recorded statement:</p>
              <p className="mt-1 italic text-foreground">“{activeCase.reportedMessage}”</p>
              <p className="mt-1.5 font-medium text-primary">
                Classified: {activeCase.classification.reason} ({activeCase.classification.confidence}%) · Reminders{" "}
                {activeCase.status === "Pending Payment Verification" || activeCase.status === "Dispute Hold"
                  ? "Paused Automatically"
                  : "Policy-Controlled"}
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-xs">Update Situation</Label>
              <Textarea
                rows={3}
                placeholder="e.g. My salary is delayed till 18th / I already paid via UPI..."
                value={situationText}
                onChange={(e) => setSituationText(e.target.value)}
              />
              <Input
                placeholder="Optional UPI / NEFT UTR Reference (e.g. 432198765432)"
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)}
              />
              <Button
                size="sm"
                disabled={!situationText.trim()}
                onClick={() => {
                  submitBorrowerReason(activeCase.caseId, situationText, utrInput);
                  toast.success("Your situation has been recorded and recovery workflow updated.");
                  setSituationText("");
                  setUtrInput("");
                }}
              >
                Submit Update
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 2. Request Intelligent EMI Flexibility (Cat A / B) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="size-4 text-primary" />
              Request Intelligent Flexible EMI Plan
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <EmiScoreSpotlight
              score={activeCase.repaymentScore}
              factors={activeCase.repaymentScoreFactors}
              thresholdRequired={flexAssess.thresholdRequired}
              categoryLabel={flexAssess.category}
            />
            <div className="rounded-md border bg-muted/40 p-3 space-y-1">
              <p className="font-semibold text-foreground">{flexAssess.category}</p>
              <p className="text-muted-foreground">{flexAssess.policyNote}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Amount You Can Pay Now (₹)</Label>
                <Input
                  type="number"
                  value={partialAmt}
                  onChange={(e) => setPartialAmt(e.target.value)}
                  className="mt-1 h-9"
                />
              </div>
              <div>
                <Label className="text-xs">Flexible Tenure (Months)</Label>
                <Select value={months} onValueChange={setMonths}>
                  <SelectTrigger className="mt-1 h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3">3 Months</SelectItem>
                    <SelectItem value="4">4 Months</SelectItem>
                    <SelectItem value="5">5 Months</SelectItem>
                    <SelectItem value="6">6 Months</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-md bg-muted p-3 text-center">
              <div>
                <p className="text-[11px] text-muted-foreground">Monthly EMI</p>
                <p className="font-semibold">{inr(activeCase.overdueAmount)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Pay Now</p>
                <p className="font-semibold text-success">{inr(partialNowNum)}</p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Carried Forward</p>
                <p className="font-semibold text-primary">{inr(carriedForward)}</p>
              </div>
            </div>

            <Input
              value={flexReason}
              onChange={(e) => setFlexReason(e.target.value)}
              placeholder="Reason for requesting flexibility..."
            />

            <Button
              size="sm"
              onClick={() => {
                requestFlexibility(activeCase.caseId, partialNowNum, Number(months), flexReason);
                toast.success("Flexible EMI request submitted for Collection Manager approval.");
              }}
            >
              <ShieldCheck className="mr-1.5 size-3.5" />
              Submit for Lender Approval
            </Button>
          </CardContent>
        </Card>

        {/* 3. Pay via UPI (Simulated Gateway) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="size-4 text-primary" />
              Make UPI Payment (Verified Gateway Flow)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              Paying via UPI initiates provider verification. Recovery reminders are paused immediately while settlement completes.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  const utr = `UPI${Date.now().toString().slice(-9)}`;
                  const res = simulatePaymentWebhook(
                    activeCase.caseId,
                    "Provider Confirmed",
                    activeCase.overdueAmount,
                    utr,
                    `BORR-${activeCase.caseId}-${utr}`,
                  );
                  toast.success(res.message);
                }}
              >
                <CheckCircle2 className="mr-1.5 size-3.5" />
                Pay Full EMI ({inr(activeCase.overdueAmount)})
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const utr = `UPI${Date.now().toString().slice(-9)}`;
                  const res = simulatePaymentWebhook(
                    activeCase.caseId,
                    "Provider Confirmed",
                    partialNowNum || 2000,
                    utr,
                    `BORR-PART-${activeCase.caseId}-${utr}`,
                  );
                  toast.success(res.message);
                }}
              >
                Pay Partial ({inr(partialNowNum || 2000)})
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* 4. Raise Amount Dispute */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="size-4 text-primary" />
              Dispute Outstanding Amount / Fees
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              If your statement shows an incorrect balance or duplicate fee, raising a dispute pauses recovery pressure pending human audit.
            </p>
            <Input
              placeholder="Describe discrepancy (e.g. duplicate penalty of ₹3,200)..."
              value={disputeMsg}
              onChange={(e) => setDisputeMsg(e.target.value)}
            />
            <Button
              size="sm"
              variant="destructive"
              disabled={!disputeMsg.trim()}
              onClick={() => {
                raiseDisputeOrComplaint(activeCase.caseId, "Dispute", disputeMsg, "Borrower Portal Dispute Submission");
                toast.warning("Dispute logged — case placed on Dispute Hold for human review.");
                setDisputeMsg("");
              }}
            >
              Submit Dispute & Pause Collection
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
