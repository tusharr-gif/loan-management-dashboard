import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { EmiScorePill, resolveEmiCreditScore } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { calcEmi, inr, inrShort, outstanding, type LoanType } from "@/lib/loan-data";

export const Route = createFileRoute("/loans")({
  head: () => ({ meta: [{ title: "Loans — Recover-IQ" }] }),
  component: Loans,
});

const TYPES: LoanType[] = ["Home", "Personal", "Business", "Vehicle", "Gold"];
const FILTERS = ["All", "Pending", "Active", "Overdue", "Closed"] as const;

function Loans() {
  const { loans, customers, cases, addLoan, setStatus } = useLoanStore();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ customerId: "", type: "Personal" as LoanType, amount: "500000", rate: "11", tenure: "36" });
  const amount = Number(form.amount), rate = Number(form.rate), tenure = Number(form.tenure);
  const emi = calcEmi(amount, rate, tenure);
  const valid = form.customerId && amount > 0 && rate >= 0 && rate <= 40 && tenure > 0 && tenure <= 360;
  const rows = loans.filter((l) => filter === "All" || l.status === filter);
  const name = (id: string) => customers.find((c) => c.id === id)?.name ?? id;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Loans"
        subtitle="Applications, approvals and repayment progress"
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="size-4" />New loan application</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New loan application</DialogTitle></DialogHeader>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label>Customer</Label>
                  <Select value={form.customerId} onValueChange={(v) => setForm({ ...form, customerId: v })}>
                    <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select customer" /></SelectTrigger>
                    <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} ({c.id})</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Loan type</Label>
                  <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as LoanType })}>
                    <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                    <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label htmlFor="amount">Amount (₹)</Label><Input id="amount" type="number" className="mt-1.5" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
                <div><Label htmlFor="rate">Interest rate (% p.a.)</Label><Input id="rate" type="number" step="0.1" className="mt-1.5" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></div>
                <div><Label htmlFor="tenure">Tenure (months)</Label><Input id="tenure" type="number" className="mt-1.5" value={form.tenure} onChange={(e) => setForm({ ...form, tenure: e.target.value })} /></div>
              </div>
              <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted p-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Monthly EMI</p><p className="font-display text-xl">{inr(emi)}</p></div>
                <div><p className="text-xs text-muted-foreground">Total interest</p><p className="font-medium">{inr(Math.max(0, emi * tenure - amount))}</p></div>
                <div><p className="text-xs text-muted-foreground">Total payable</p><p className="font-medium">{inr(emi * tenure)}</p></div>
              </div>
              <DialogFooter>
                <Button disabled={!valid} onClick={() => { addLoan({ customerId: form.customerId, type: form.type, amount, rate, tenure }); setOpen(false); setFilter("Pending"); }}>Submit for approval</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />
      <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)} className="mb-4">
        <TabsList>
          {FILTERS.map((f) => <TabsTrigger key={f} value={f}>{f} <span className="ml-1.5 text-xs text-muted-foreground">{f === "All" ? loans.length : loans.filter((l) => l.status === f).length}</span></TabsTrigger>)}
        </TabsList>
      </Tabs>
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Loan</TableHead><TableHead>Customer</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Rate</TableHead><TableHead className="text-right">EMI</TableHead><TableHead className="w-44">Repayment</TableHead><TableHead>EMI Credit Score</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead>Status</TableHead><TableHead /></TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((l) => {
              const cust = customers.find((c) => c.id === l.customerId);
              const emiScore = cust ? resolveEmiCreditScore({ customer: cust, loan: l, loans, cases }) : undefined;
              return (
              <TableRow key={l.id}>
                <TableCell><p className="font-medium">{l.id}</p><p className="text-xs text-muted-foreground">{l.type} · {l.startDate}</p></TableCell>
                <TableCell>{name(l.customerId)}</TableCell>
                <TableCell className="text-right">{inrShort(l.amount)}</TableCell>
                <TableCell className="text-right">{l.rate}%</TableCell>
                <TableCell className="text-right">{inr(calcEmi(l.amount, l.rate, l.tenure))}</TableCell>
                <TableCell>
                  <Progress value={(l.paidEmis / l.tenure) * 100} className="h-1.5" />
                  <p className="mt-1 text-xs text-muted-foreground">{l.paidEmis} / {l.tenure} EMIs</p>
                </TableCell>
                <TableCell>
                  {emiScore ? <EmiScorePill score={emiScore.score} factors={emiScore.factors} sourceLabel={emiScore.sourceLabel} /> : "—"}
                </TableCell>
                <TableCell className="text-right font-medium">{l.status === "Pending" ? "—" : inrShort(outstanding(l))}</TableCell>
                <TableCell><StatusBadge status={l.status} /></TableCell>
                <TableCell>
                  {l.status === "Pending" && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => setStatus(l.id, "Active")}><Check className="size-3.5" />Approve</Button>
                      <Button size="icon" variant="ghost" aria-label="Reject" onClick={() => setStatus(l.id, "Closed")}><X className="size-4" /></Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
              );
            })}
            {rows.length === 0 && <TableRow><TableCell colSpan={10} className="py-10 text-center text-muted-foreground">No loans in this category.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
