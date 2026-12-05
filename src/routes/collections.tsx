import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { EmiScorePill, resolveEmiCreditScore } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { calcEmi, inr, type Payment } from "@/lib/loan-data";

export const Route = createFileRoute("/collections")({
  head: () => ({ meta: [{ title: "EMI Collections — Recover-IQ" }] }),
  component: Collections,
});

const MODES: Payment["mode"][] = ["UPI", "NEFT", "Cash", "Cheque"];

function Collections() {
  const { loans, customers, payments, cases, recordPayment, simulatePaymentWebhook } = useLoanStore();
  const [modes, setModes] = useState<Record<string, Payment["mode"]>>({});
  const due = loans
    .filter((l) => l.status === "Active" || l.status === "Overdue")
    .sort((a, b) => (a.status === "Overdue" ? -1 : 0) - (b.status === "Overdue" ? -1 : 0));
  const cust = (id: string) => customers.find((c) => c.id === id);
  const collected = payments.reduce((s, p) => s + p.amount, 0);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="EMI collections & payment ledger"
        subtitle={`${due.length} loans due this cycle · ${inr(collected)} verified collections so far`}
      />
      <Card className="overflow-x-auto">
        <CardHeader>
          <CardTitle className="text-base">Due this month (Payment-Truth Gate Enforced)</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Loan</TableHead>
              <TableHead className="text-right">EMI</TableHead>
              <TableHead>Next EMI</TableHead>
              <TableHead>EMI Credit Score</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-72">Record / Verify Payment</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {due.map((l) => {
              const c = cust(l.customerId);
              const mode = modes[l.id] ?? "UPI";
              const linkedCase = cases.find((rc) => rc.loanId === l.id && rc.status !== "Resolved");
              const emiAmt = Math.round(calcEmi(l.amount, l.rate, l.tenure));
              const isDisputed = linkedCase?.status === "Dispute Hold";
              const emiScore = c ? resolveEmiCreditScore({ customer: c, loan: l, loans, cases }) : undefined;
              return (
                <TableRow key={l.id}>
                  <TableCell>
                    <p className="font-medium">{c?.name}</p>
                    <p className="text-xs text-muted-foreground">{c?.phone}</p>
                  </TableCell>
                  <TableCell>
                    <p>{l.id}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.type} {linkedCase ? `· ${linkedCase.caseId}` : ""}
                    </p>
                  </TableCell>
                  <TableCell className="text-right font-medium">{inr(emiAmt)}</TableCell>
                  <TableCell className="text-sm">
                    #{l.paidEmis + 1} of {l.tenure}
                  </TableCell>
                  <TableCell>
                    {emiScore ? <EmiScorePill score={emiScore.score} factors={emiScore.factors} sourceLabel={emiScore.sourceLabel} /> : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <StatusBadge status={l.status} />
                      {linkedCase && <StatusBadge status={linkedCase.paymentState} />}
                    </div>
                  </TableCell>
                  <TableCell>
                    {isDisputed && linkedCase ? (
                      <Button asChild size="sm" variant="outline">
                        <Link to="/cases" search={{ caseId: linkedCase.caseId }}>
                          Dispute Hold — Inspect
                        </Link>
                      </Button>
                    ) : (
                      <div className="flex gap-2">
                        <Select value={mode} onValueChange={(v) => setModes({ ...modes, [l.id]: v as Payment["mode"] })}>
                          <SelectTrigger className="h-8 w-24">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {MODES.map((m) => (
                              <SelectItem key={m} value={m}>
                                {m}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          onClick={() => {
                            if (linkedCase) {
                              const utr = `${mode}${Date.now().toString().slice(-8)}`;
                              const res = simulatePaymentWebhook(
                                linkedCase.caseId,
                                "Posted & Reconciled",
                                emiAmt,
                                utr,
                                `COLL-${linkedCase.caseId}-${utr}`,
                              );
                              toast.success(res.message);
                            } else {
                              recordPayment(l.id, mode);
                              toast.success("EMI payment verified & posted.");
                            }
                          }}
                        >
                          Verify & Mark Paid
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
      <Card className="mt-6 overflow-x-auto">
        <CardHeader>
          <CardTitle className="text-base">Verified Payment History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Receipt</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Loan</TableHead>
                <TableHead>Mode & UTR</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => {
                const l = loans.find((x) => x.id === p.loanId);
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs">{p.id}</TableCell>
                    <TableCell>{p.date}</TableCell>
                    <TableCell>{l && cust(l.customerId)?.name}</TableCell>
                    <TableCell>{p.loanId}</TableCell>
                    <TableCell>
                      {p.mode} {p.utr ? `· ${p.utr}` : ""}
                    </TableCell>
                    <TableCell className="text-right font-medium text-success">{inr(p.amount)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
