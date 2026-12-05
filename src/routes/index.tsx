import { createFileRoute, Link } from "@tanstack/react-router";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowUpRight, Landmark, Users, Wallet, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { useLoanStore } from "@/components/loan-store";
import { calcEmi, inr, inrShort, outstanding } from "@/lib/loan-data";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Overview — Suvidha Finance" }] }),
  component: Overview,
});

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

function Overview() {
  const { customers, loans, payments } = useLoanStore();
  const live = loans.filter((l) => l.status === "Active" || l.status === "Overdue");
  const disbursed = loans.filter((l) => l.status !== "Pending").reduce((s, l) => s + l.amount, 0);
  const book = live.reduce((s, l) => s + outstanding(l), 0);
  const overdue = loans.filter((l) => l.status === "Overdue");
  const monthlyEmi = live.reduce((s, l) => s + calcEmi(l.amount, l.rate, l.tenure), 0);
  const pending = loans.filter((l) => l.status === "Pending");

  const byType = Object.entries(
    live.reduce<Record<string, number>>((a, l) => ((a[l.type] = (a[l.type] ?? 0) + outstanding(l)), a), {}),
  ).map(([name, value]) => ({ name, value: Math.round(value) }));
  const collections = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m, i) => ({ m, value: Math.round(monthlyEmi * (0.82 + i * 0.03)) }));
  const name = (id: string) => customers.find((c) => c.id === id)?.name ?? id;

  const stats = [
    { label: "Outstanding loan book", value: inrShort(book), note: `${live.length} live loans`, icon: Landmark },
    { label: "Total disbursed", value: inrShort(disbursed), note: "Lifetime", icon: ArrowUpRight },
    { label: "Expected EMI / month", value: inrShort(monthlyEmi), note: "From live loans", icon: Wallet },
    { label: "Customers", value: String(customers.length), note: `${pending.length} applications pending`, icon: Users },
  ];

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Portfolio overview" subtitle="Live position of your lending book" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-sm text-muted-foreground">{label}<Icon className="size-4" /></div>
              <p className="mt-3 font-display text-3xl text-foreground">{value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {overdue.length > 0 && (
        <div className="mt-6 flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{overdue.length} loans are overdue — {inr(overdue.reduce((s, l) => s + calcEmi(l.amount, l.rate, l.tenure), 0))} EMI at risk.</span>
          <Link to="/collections" className="font-medium underline underline-offset-4">Review</Link>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">EMI collections (last 6 months)</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collections}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="m" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => inrShort(v)} width={70} />
                <Tooltip formatter={(v: number) => inr(v)} cursor={{ fill: "var(--muted)" }} />
                <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Book by loan type</CardTitle></CardHeader>
          <CardContent>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={byType} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                    {byType.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => inr(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {byType.map((t, i) => (
                <li key={t.name} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                  <span className="flex-1 text-muted-foreground">{t.name}</span>{inrShort(t.value)}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between"><CardTitle className="flex items-center gap-2 text-base"><Clock className="size-4" />Pending approvals</CardTitle><Link to="/loans" className="text-sm text-muted-foreground hover:text-foreground">View all</Link></CardHeader>
          <CardContent className="divide-y">
            {pending.length === 0 && <p className="text-sm text-muted-foreground">No pending applications.</p>}
            {pending.map((l) => (
              <div key={l.id} className="flex items-center justify-between py-3 text-sm">
                <div className="min-w-0"><p className="font-medium">{name(l.customerId)}</p><p className="text-xs text-muted-foreground">{l.id} · {l.type}</p></div>
                <span className="shrink-0 font-medium">{inr(l.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Recent payments</CardTitle></CardHeader>
          <CardContent className="divide-y">
            {payments.slice(0, 5).map((p) => {
              const l = loans.find((x) => x.id === p.loanId);
              return (
                <div key={p.id} className="flex items-center justify-between py-3 text-sm">
                  <div className="min-w-0"><p className="font-medium">{l ? name(l.customerId) : p.loanId}</p><p className="text-xs text-muted-foreground">{p.loanId} · {p.mode} · {p.date}</p></div>
                  <div className="flex shrink-0 items-center gap-3"><span className="font-medium text-success">+{inr(p.amount)}</span>{l && <StatusBadge status={l.status} />}</div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
