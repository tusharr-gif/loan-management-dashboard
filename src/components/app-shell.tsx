import { Link, Outlet } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Users,
  Landmark,
  Wallet,
  ShieldCheck,
  BriefcaseBusiness,
  Smartphone,
  UserCheck,
  Clock,
  Eye,
  EyeOff,
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useLoanStore } from "@/components/loan-store";
import { VoiceCopilot } from "@/components/voice-copilot";
import { RBI_WINDOW_END_HOUR, RBI_WINDOW_START_HOUR, type UserRole } from "@/lib/recovery-engine";

const ROLES: UserRole[] = [
  "Collection Manager",
  "Bank Administrator",
  "Field Agent",
  "Borrower / Customer",
];

const NAV_ITEMS = [
  { to: "/", label: "Overview", icon: LayoutDashboard, roles: ROLES },
  { to: "/cases", label: "Recovery Cases", icon: BriefcaseBusiness, roles: ["Collection Manager", "Bank Administrator", "Field Agent"] as UserRole[] },
  { to: "/field-agent", label: "Field Agent App", icon: Smartphone, roles: ["Collection Manager", "Bank Administrator", "Field Agent"] as UserRole[] },
  { to: "/borrower", label: "Borrower Portal", icon: UserCheck, roles: ROLES },
  { to: "/compliance", label: "Compliance & Audit", icon: ShieldCheck, roles: ["Collection Manager", "Bank Administrator"] as UserRole[] },
  { to: "/collections", label: "EMI Collections", icon: Wallet, roles: ["Collection Manager", "Bank Administrator"] as UserRole[] },
  { to: "/loans", label: "Loans", icon: Landmark, roles: ["Collection Manager", "Bank Administrator"] as UserRole[] },
  { to: "/customers", label: "Customers", icon: Users, roles: ["Collection Manager", "Bank Administrator"] as UserRole[] },
] as const;

export function AppShell() {
  const { role, setRole, unmaskPii, setUnmaskPii, simulatedHourIst, setSimulatedHourIst, cases, offlineQueue } =
    useLoanStore();

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));
  const activeCasesCount = cases.filter((c) => c.status !== "Resolved").length;
  const rbiPermitted =
    simulatedHourIst >= RBI_WINDOW_START_HOUR && simulatedHourIst < RBI_WINDOW_END_HOUR;

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col bg-gradient-to-b from-sidebar to-[oklch(0.12_0.038_258)] text-sidebar-foreground shadow-xl md:flex">
        <div className="flex items-center gap-3 border-b border-sidebar-border px-6 py-5">
          <img
            src="/bankx-logo.svg"
            alt="BANK_X Logo"
            className="size-9 shrink-0 rounded-lg shadow-sm"
          />
          <div>
            <p className="font-display text-lg font-bold tracking-tight leading-none text-white">BANK_X</p>
            <p className="mt-1 text-[11px] font-medium text-sky-300/90">Recovery Intelligence AI</p>
          </div>
        </div>
        <nav className="mt-3 flex flex-col gap-1 px-3">
          {visibleNav.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" }}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/75 transition-all duration-150 hover:bg-white/10 hover:text-white data-[status=active]:bg-sidebar-accent data-[status=active]:font-semibold data-[status=active]:text-white data-[status=active]:shadow-sm"
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1 truncate">{label}</span>
              {to === "/cases" && activeCasesCount > 0 && (
                <span className="rounded-full bg-sidebar-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-sidebar-primary">
                  {activeCasesCount}
                </span>
              )}
              {to === "/field-agent" && offlineQueue.length > 0 && (
                <span className="rounded-full bg-warning/25 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                  {offlineQueue.length}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-2 border-t border-sidebar-border px-5 py-4 text-xs text-sidebar-foreground/70">
          <div className="flex items-center justify-between">
            <span>RBI Window</span>
            <span className={rbiPermitted ? "font-medium text-emerald-300" : "font-medium text-rose-300"}>
              {String(simulatedHourIst).padStart(2, "0")}:00 IST
            </span>
          </div>
          <p className="text-[11px] text-sidebar-foreground/55">
            One case · One trail · Full visibility
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
          <nav className="flex gap-3 overflow-x-auto text-sm md:hidden">
            {visibleNav.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: to === "/" }}
                className="whitespace-nowrap text-muted-foreground data-[status=active]:font-semibold data-[status=active]:text-foreground"
              >
                {label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-2 text-xs text-muted-foreground md:flex">
            <span className="font-medium text-foreground">Quasar 5.0 FinTech</span>
            <span>·</span>
            <span>Reason-based recovery intelligence with payment truth & ethical controls</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSimulatedHourIst(rbiPermitted ? 21 : 14)}
              title="Toggle IST clock between 14:00 (permitted) and 21:00 (RBI quiet hours)"
              className="h-8 gap-1.5 text-xs"
            >
              <Clock className="size-3.5" />
              <span>{String(simulatedHourIst).padStart(2, "0")}:00 IST</span>
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${rbiPermitted ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}>
                {rbiPermitted ? "RBI OK" : "Quiet Hrs"}
              </span>
            </Button>

            {(role === "Bank Administrator" || role === "Collection Manager") && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setUnmaskPii(!unmaskPii)}
                className="h-8 gap-1.5 text-xs"
              >
                {unmaskPii ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                <span>{unmaskPii ? "PII Unmasked" : "PII Masked"}</span>
              </Button>
            )}

            <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
              <SelectTrigger className="h-8 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 md:px-8">{Outlet ? <Outlet /> : null}</main>
      </div>
      <VoiceCopilot />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode | undefined;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-2xl text-foreground md:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

const tone: Record<string, string> = {
  Active: "bg-success/12 text-success",
  Resolved: "bg-success/12 text-success",
  "Posted & Reconciled": "bg-success/12 text-success",
  "Digital Self-Cure": "bg-success/12 text-success",
  Approved: "bg-success/12 text-success",
  Kept: "bg-success/12 text-success",
  Pending: "bg-warning/15 text-warning-foreground",
  "Pending Payment Verification": "bg-warning/15 text-warning-foreground",
  "Provider Confirmed": "bg-warning/15 text-warning-foreground",
  Initiated: "bg-warning/15 text-warning-foreground",
  Settled: "bg-warning/15 text-warning-foreground",
  "Hardship Review": "bg-warning/15 text-warning-foreground",
  "Flexibility Active": "bg-primary/12 text-primary",
  "Promise Tracked": "bg-primary/12 text-primary",
  Overdue: "bg-destructive/10 text-destructive",
  "Dispute Hold": "bg-destructive/10 text-destructive",
  Ambiguous: "bg-destructive/10 text-destructive",
  Broken: "bg-destructive/10 text-destructive",
  High: "bg-destructive/10 text-destructive",
  Medium: "bg-warning/15 text-warning-foreground",
  Low: "bg-success/12 text-success",
  "Field Agent": "bg-destructive/10 text-destructive",
  "Human Hold / Review": "bg-warning/15 text-warning-foreground",
  Closed: "bg-muted text-muted-foreground",
  Open: "bg-secondary text-secondary-foreground",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tone[status] ?? "bg-muted text-muted-foreground"}`}>
      {status}
    </span>
  );
}
