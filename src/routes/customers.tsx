import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app-shell";
import { EmiScorePill, resolveEmiCreditScore } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { inr, inrShort, outstanding } from "@/lib/loan-data";
import { maskPii } from "@/lib/recovery-engine";

export const Route = createFileRoute("/customers")({
  head: () => ({ meta: [{ title: "Customers — Recover-IQ" }] }),
  component: Customers,
});

const schema = z.object({
  name: z.string().trim().min(2, "Enter full name").max(100),
  phone: z.string().trim().regex(/^[0-9 ]{10,12}$/, "10-digit mobile number"),
  email: z.string().trim().email("Invalid email").max(255),
  city: z.string().trim().min(2, "Enter city").max(60),
  pan: z.string().trim().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Invalid PAN (e.g. ABCDE1234F)"),
  income: z.coerce.number().positive("Enter monthly income"),
  creditScore: z.coerce.number().int().min(300, "300–900").max(900, "300–900"),
});

const scoreTone = (s: number) => (s >= 750 ? "text-success" : s >= 680 ? "text-warning-foreground" : "text-destructive");

function Customers() {
  const { customers, loans, cases, addCustomer, role, unmaskPii } = useLoanStore();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rows = customers.filter((c) => `${c.name} ${c.id} ${c.city} ${c.phone}`.toLowerCase().includes(q.toLowerCase()));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const r = schema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    addCustomer(r.data);
    setErrors({});
    setOpen(false);
  }

  const fields: [keyof z.infer<typeof schema>, string, string][] = [
    ["name", "Full name", "text"], ["phone", "Mobile", "tel"], ["email", "Email", "email"], ["city", "City", "text"],
    ["pan", "PAN", "text"], ["income", "Monthly income (₹)", "number"], ["creditScore", "CIBIL score", "number"],
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Customers"
        subtitle={`${customers.length} borrowers on record`}
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button><Plus className="size-4" />Add customer</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New customer</DialogTitle></DialogHeader>
              <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
                {fields.map(([k, label, type]) => (
                  <div key={k} className={k === "name" || k === "email" ? "sm:col-span-2" : ""}>
                    <Label htmlFor={k}>{label}</Label>
                    <Input id={k} name={k} type={type} className="mt-1.5" />
                    {errors[k] && <p className="mt-1 text-xs text-destructive">{errors[k]}</p>}
                  </div>
                ))}
                <DialogFooter className="sm:col-span-2"><Button type="submit">Save customer</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />
      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Search name, ID, city, phone" value={q} onChange={(e) => setQ(e.target.value)} className="bg-card pl-9" />
      </div>
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow><TableHead>Customer</TableHead><TableHead>Contact</TableHead><TableHead>PAN</TableHead><TableHead className="text-right">Income / mo</TableHead><TableHead className="text-right">CIBIL</TableHead><TableHead>EMI Credit Score</TableHead><TableHead className="text-right">Loans</TableHead><TableHead className="text-right">Outstanding</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => {
              const cl = loans.filter((l) => l.customerId === c.id);
              const due = cl.filter((l) => l.status === "Active" || l.status === "Overdue").reduce((s, l) => s + outstanding(l), 0);
              const emiScore = resolveEmiCreditScore({ customer: c, loans, cases });
              return (
                <TableRow key={c.id}>
                  <TableCell><p className="font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{c.id} · {c.city}</p></TableCell>
                  <TableCell className="text-sm"><p>{maskPii(c.phone, "phone", role, unmaskPii)}</p><p className="text-xs text-muted-foreground">{maskPii(c.email, "email", role, unmaskPii)}</p></TableCell>
                  <TableCell className="font-mono text-xs">{maskPii(c.pan, "pan", role, unmaskPii)}</TableCell>
                  <TableCell className="text-right">{inr(c.income)}</TableCell>
                  <TableCell className={`text-right font-semibold ${scoreTone(c.creditScore)}`}>{c.creditScore}</TableCell>
                  <TableCell>
                    <EmiScorePill score={emiScore.score} factors={emiScore.factors} sourceLabel={emiScore.sourceLabel} />
                  </TableCell>
                  <TableCell className="text-right">{cl.length}</TableCell>
                  <TableCell className="text-right font-medium">{due ? inrShort(due) : "—"}</TableCell>
                </TableRow>
              );
            })}
            {rows.length === 0 && <TableRow><TableCell colSpan={8} className="py-10 text-center text-muted-foreground">No customers match your search.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
