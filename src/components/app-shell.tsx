import { Link, Outlet } from "@tanstack/react-router";
import { LayoutDashboard, Users, Landmark, Wallet, Building2, Bell } from "lucide-react";

const nav = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/customers", label: "Customers", icon: Users },
  { to: "/loans", label: "Loans", icon: Landmark },
  { to: "/collections", label: "EMI Collections", icon: Wallet },
] as const;

export function AppShell() {
  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex items-center gap-3 px-6 py-6">
          <div className="flex size-9 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
            <Building2 className="size-5" />
          </div>
          <div>
            <p className="font-display text-lg leading-none">Suvidha Finance</p>
            <p className="mt-1 text-xs text-sidebar-foreground/60">Loan Management</p>
          </div>
        </div>
        <nav className="mt-4 flex flex-col gap-1 px-3">
          {nav.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} activeOptions={{ exact: true }}
              className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:text-sidebar-foreground data-[status=active]:font-medium">
              <Icon className="size-4" />{label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-sidebar-border px-6 py-4 text-xs text-sidebar-foreground/60">
          Branch: Connaught Place, Delhi
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b bg-card px-6 py-3">
          <nav className="flex gap-3 overflow-x-auto text-sm md:hidden">
            {nav.map(({ to, label }) => (
              <Link key={to} to={to} activeOptions={{ exact: true }} className="whitespace-nowrap text-muted-foreground data-[status=active]:font-semibold data-[status=active]:text-foreground">{label}</Link>
            ))}
          </nav>
          <p className="hidden text-sm text-muted-foreground md:block">Welcome back, Branch Manager</p>
          <div className="flex shrink-0 items-center gap-4">
            <Bell className="size-4 text-muted-foreground" />
            <div className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">BM</div>
          </div>
        </header>
        <main className="flex-1 px-4 py-8 md:px-8"><Outlet /></main>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-display text-3xl text-foreground">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

const tone: Record<string, string> = {
  Active: "bg-success/12 text-success",
  Pending: "bg-warning/15 text-warning-foreground",
  Overdue: "bg-destructive/10 text-destructive",
  Closed: "bg-muted text-muted-foreground",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${tone[status] ?? ""}`}>{status}</span>;
}
