import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { EmiScorePill } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { inr, inrShort } from "@/lib/loan-data";
import { isLoanPaidConfirmed } from "@/lib/recovery-engine";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Overview — Recover-IQ" }] }),
  component: Overview,
});

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

function Overview() {
  const { customers, loans, payments, cases, auditLog, simulatedHourIst } = useLoanStore();

  const activeCases = cases.filter((c) => c.status !== "Resolved");
  const totalAtRisk = activeCases.reduce((sum, c) => sum + c.overdueAmount, 0);
  const verifiedPayments = payments.filter((p) => p.verified !== false);
  const verifiedAmount = verifiedPayments.reduce((sum, p) => sum + p.amount, 0);

  const blockedNudges = auditLog.filter((e) => e.policyRule?.startsWith("BLOCKED") || e.action.includes("BLOCKED")).length;
  const activeHolds = cases.filter(
    (c) =>
      c.status === "Dispute Hold" ||
      c.status === "Pending Payment Verification" ||
      c.status === "Hardship Review",
  ).length;
  const pendingApprovals = cases.filter(
    (c) => c.managerDecision === "Pending Review" || c.flexibility.status === "Requested",
  ).length;

  const reasonCounts = Object.entries(
    cases.reduce<Record<string, number>>((acc, c) => {
      const k = c.classification.reason;
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([reason, count]) => ({ reason, count }));

  const channelSplit = Object.entries(
    cases.reduce<Record<string, number>>((acc, c) => {
      acc[c.channel] = (acc[c.channel] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([name, value]) => ({ name, value }));

  const riskDistribution = [
    { name: "Low Risk", value: cases.filter((c) => c.riskTier === "Low").length, color: "#10b981" },
    { name: "Medium Risk", value: cases.filter((c) => c.riskTier === "Medium").length, color: "#f59e0b" },
    { name: "High Risk", value: cases.filter((c) => c.riskTier === "High").length, color: "#ef4444" },
  ];

  const recoveryTrend = [
    { month: "Jul", rate: 72, verified: 112000 },
    { month: "Aug", rate: 76, verified: 128000 },
    { month: "Sep", rate: 80, verified: 141000 },
    { month: "Oct", rate: 78, verified: 136000 },
    { month: "Nov", rate: 85, verified: 164000 },
    { month: "Dec", rate: 89, verified: verifiedAmount },
  ];

  const nameOf = (customerId: string) =>
    customers.find((c) => c.id === customerId)?.name ?? customerId;

  const stats = [
    {
      label: "Active Recovery Cases",
      value: String(activeCases.length),
      note: `${inrShort(totalAtRisk)} EMI at risk across ${cases.length} total cases`,
      icon: AlertTriangle,
    },
    {
      label: "Verified Collections",
      value: inrShort(verifiedAmount),
      note: `${verifiedPayments.length} gateway/ledger confirmed receipts`,
      icon: Wallet,
    },
    {
      label: "Ethical & Truth Saves",
      value: String(blockedNudges + activeHolds),
      note: `${blockedNudges} blocked nudges · ${activeHolds} active holds`,
      icon: ShieldCheck,
    },
    {
      label: "Pending Human Reviews",
      value: String(pendingApprovals),
      note: `Manager decisions & Cat A/B flexibility`,
      icon: Clock,
    },
  ];

  const demoJourneys = [
    {
      caseId: "CASE-101",
      title: "Journey 1: Salary Delay",
      tag: "Reason-Aware Follow-Up",
      summary: "Amit Patel reported a 10-day payroll shift. AI classifies 'Salary Delay' (94%) & schedules Promise-to-Pay without field escalation.",
      icon: Sparkles,
      toneClass: "border-primary/25 bg-primary/5",
    },
    {
      caseId: "CASE-102",
      title: "Journey 2: Already Paid, Not Posted",
      tag: "Payment-Truth Gate",
      summary: "Vikram Singh shared UPI UTR 432198765432. State is 'Provider Confirmed' — automated reminders are suppressed until ledger reconciles.",
      icon: CheckCircle2,
      toneClass: "border-warning/40 bg-warning/10",
    },
    {
      caseId: "CASE-103",
      title: "Journey 3: Disputed Amount",
      tag: "Dispute Hold & Human Queue",
      summary: "Meera Nair disputed duplicate ₹3,200 penalty. Case placed on Dispute Hold, evidence preserved, and routed to Grievance queue.",
      icon: Scale,
      toneClass: "border-destructive/30 bg-destructive/5",
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="BANK_X Command Overview"
        subtitle="Unified case truth, explainable priority, RBI guardrails and human-in-the-loop recovery"
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/compliance">Audit & Guardrails</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/cases">
                Open Case Workspace
                <ArrowRight className="ml-1.5 size-4" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="rounded-xl bg-gradient-to-r from-[oklch(0.23_0.095_292)] via-[oklch(0.32_0.135_288)] to-[oklch(0.50_0.14_236)] p-5 text-white shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/20 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-sky-200 ring-1 ring-sky-300/30">
              <Sparkles className="size-3" />
              REASON-BASED RECOVERY INTELLIGENCE
            </span>
            <h2 className="mt-2 font-display text-xl font-semibold tracking-tight text-white">
              “Understand the borrower before recovering the payment.”
            </h2>
            <p className="mt-1 text-xs text-sky-100/90">
              Verify payment truth first → Classify reported reason with confidence → Apply Category A/B flexibility & RBI controls → Preserve immutable audit trail.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button asChild size="sm" className="bg-sky-400 text-slate-950 hover:bg-sky-300 font-semibold">
              <Link to="/borrower">Borrower Portal</Link>
            </Button>
            <Button asChild size="sm" variant="secondary" className="bg-white/15 text-white hover:bg-white/25 border-0">
              <Link to="/field-agent">Field Agent App</Link>
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
        {stats.map(({ label, value, note, icon: Icon }) => (
          <Card key={label} className="transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>{label}</span>
                <Icon className="size-4 text-primary" />
              </div>
              <p className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground">{value}</p>
              <p className="mt-1 text-xs text-muted-foreground">{note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {(simulatedHourIst < 8 || simulatedHourIst >= 19) && (
        <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          <ShieldAlert className="size-4 shrink-0" />
          <span>
            <strong>RBI Quiet Hours Active ({String(simulatedHourIst).padStart(2, "0")}:00 IST):</strong> Outbound SMS, WhatsApp, Email, and Telecalling are deterministically blocked until 08:00 IST.
          </span>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">3 Core Hackathon Demo Journeys — Reason-Based Recovery in Action</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          {demoJourneys.map(({ caseId, title, tag, summary, icon: Icon, toneClass }) => {
            const c = cases.find((x) => x.caseId === caseId);
            return (
              <div key={caseId} className={`flex flex-col justify-between rounded-lg border p-4 ${toneClass}`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-foreground">
                      <Icon className="size-3.5" />
                      {tag}
                    </span>
                    {c && <StatusBadge status={c.status} />}
                  </div>
                  <h3 className="mt-2 font-semibold text-foreground">{title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{summary}</p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                  <span className="font-mono text-xs text-muted-foreground">{caseId}</span>
                  <Button asChild size="sm" variant="secondary" className="h-7 text-xs">
                    <Link to="/cases" search={{ caseId }}>
                      Inspect Flow
                      <ArrowRight className="ml-1 size-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Animated Recovery Trend Area Chart + Risk Distribution Donut (matching reference layout) */}
      <div className="grid gap-6 lg:grid-cols-3 animate-in fade-in slide-in-from-bottom-2 duration-700">
        <Card className="lg:col-span-2 transition-all duration-200 hover:shadow-md">
          <CardHeader className="flex-row items-center justify-between pb-2">
            <div>
              <CardTitle className="font-display text-base font-bold">Recovery & Resolution Trends</CardTitle>
              <p className="text-xs text-muted-foreground">Verified resolution rate (%) across monthly cycles</p>
            </div>
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary">
              89% Current
            </span>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={recoveryTrend} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="recoveryAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis domain={[60, 100]} tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => `${v}%`} />
                <Tooltip formatter={(value: number) => [`${value}%`, "Resolution Rate"]} />
                <Area
                  type="monotone"
                  dataKey="rate"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#recoveryAreaGrad)"
                  dot={{ r: 4, fill: "var(--chart-1)", strokeWidth: 2, stroke: "#ffffff" }}
                  activeDot={{ r: 6 }}
                  isAnimationActive={true}
                  animationDuration={900}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="transition-all duration-200 hover:shadow-md">
          <CardHeader className="pb-2">
            <CardTitle className="font-display text-base font-bold">Risk Distribution</CardTitle>
            <p className="text-xs text-muted-foreground">Live case split across risk tiers</p>
          </CardHeader>
          <CardContent className="flex flex-col justify-between">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskDistribution}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={74}
                    paddingAngle={3}
                    isAnimationActive={true}
                    animationDuration={850}
                  >
                    {riskDistribution.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {riskDistribution.map((r) => {
                const pct = cases.length > 0 ? Math.round((r.value / cases.length) * 100) : 0;
                return (
                  <li key={r.name} className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: r.color }} />
                    <span className="flex-1 text-muted-foreground">{r.name}</span>
                    <span className="font-mono text-xs font-semibold">
                      {r.value} ({pct}%)
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 transition-all duration-200 hover:shadow-md">
          <CardHeader>
            <CardTitle className="font-display text-base font-bold">Overdue Cases by Borrower-Reported Reason</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reasonCounts} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="reason" tickLine={false} axisLine={false} fontSize={11} interval={0} angle={-12} textAnchor="end" height={50} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={36} />
                <Tooltip cursor={{ fill: "var(--muted)" }} />
                <Bar dataKey="count" fill="var(--chart-1)" radius={[6, 6, 0, 0]} isAnimationActive={true} animationDuration={850} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="transition-all duration-200 hover:shadow-md">
          <CardHeader>
            <CardTitle className="font-display text-base font-bold">Channel Routing & Holds</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={channelSplit} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={2} isAnimationActive={true} animationDuration={850}>
                    {channelSplit.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {channelSplit.map((t, i) => (
                <li key={t.name} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                  <span className="flex-1 text-muted-foreground">{t.name}</span>
                  <span className="font-medium">{t.value}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">Priority Queue Snapshot</CardTitle>
            <Link to="/cases" className="text-sm text-muted-foreground hover:text-foreground">
              Manage all
            </Link>
          </CardHeader>
          <CardContent className="divide-y">
            {[...cases]
              .sort((a, b) => b.riskPriorityScore - a.riskPriorityScore)
              .slice(0, 5)
              .map((c) => (
                <div key={c.caseId} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {nameOf(c.customerId)} <span className="font-mono text-xs text-muted-foreground">({c.caseId})</span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.classification.reason} ({c.classification.confidence}%) · {c.dpd} DPD
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <EmiScorePill
                      score={c.repaymentScore}
                      factors={c.repaymentScoreFactors}
                      sourceLabel={c.caseId}
                    />
                    <StatusBadge status={c.riskTier} />
                    <span className="font-mono text-xs font-semibold">{c.riskPriorityScore}/100</span>
                  </div>
                </div>
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">Recent Verified Payments & Loan Activity</CardTitle>
            <Link to="/collections" className="text-sm text-muted-foreground hover:text-foreground">
              Ledger
            </Link>
          </CardHeader>
          <CardContent className="divide-y">
            {payments.slice(0, 5).map((p) => {
              const l = loans.find((x) => x.id === p.loanId);
              const linkedCase = cases.find((c) => c.loanId === p.loanId);
              const paidVerified = linkedCase ? isLoanPaidConfirmed(linkedCase.paymentState) : true;
              return (
                <div key={p.id} className="flex items-center justify-between py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{l ? nameOf(l.customerId) : p.loanId}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.loanId} · {p.mode} · {p.utr ?? p.id} · {p.date}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-medium text-success">+{inr(p.amount)}</span>
                    <StatusBadge status={paidVerified ? "Posted & Reconciled" : "Verified"} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
