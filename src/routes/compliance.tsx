import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Clock, Lock, Search, Send, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { useLoanStore } from "@/components/loan-store";
import { MAX_CONTACTS_PER_WEEK, RBI_WINDOW_END_HOUR, RBI_WINDOW_START_HOUR } from "@/lib/recovery-engine";

export const Route = createFileRoute("/compliance")({
  head: () => ({ meta: [{ title: "Compliance & Audit — Recover-IQ" }] }),
  component: CompliancePage,
});

function CompliancePage() {
  const {
    simulatedHourIst,
    setSimulatedHourIst,
    cases,
    customers,
    auditLog,
    sendDigitalNudge,
  } = useLoanStore();

  const [testCaseId, setTestCaseId] = useState(cases[0]?.caseId ?? "CASE-101");
  const [testChannel, setTestChannel] = useState<"SMS" | "WhatsApp" | "Email">("SMS");
  const [auditSearch, setAuditSearch] = useState("");

  const rbiAllowed =
    simulatedHourIst >= RBI_WINDOW_START_HOUR && simulatedHourIst < RBI_WINDOW_END_HOUR;

  const exceptionCases = cases.filter(
    (c) =>
      c.status === "Dispute Hold" ||
      c.status === "Hardship Review" ||
      c.status === "Pending Payment Verification" ||
      c.complaintActive,
  );

  const approvedCount = cases.filter((c) => c.managerDecision === "Approved").length;
  const overriddenCount = cases.filter((c) => c.managerDecision === "Overridden").length;
  const blockedCount = auditLog.filter((e) => e.policyRule?.startsWith("BLOCKED") || e.action.includes("BLOCKED")).length;

  const filteredAudit = auditLog.filter((a) =>
    `${a.caseId} ${a.actor} ${a.action} ${a.policyRule ?? ""} ${a.source}`
      .toLowerCase()
      .includes(auditSearch.toLowerCase()),
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Compliance, Ethical Guardrails & Audit Trail"
        subtitle="RBI 08:00–19:00 IST contact window · Frequency caps · Dispute & payment holds · Tamper-evident logs"
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">RBI Calling Window</p>
            <p className="mt-2 font-display text-2xl">{String(simulatedHourIst).padStart(2, "0")}:00 IST</p>
            <p className={`mt-1 text-xs font-medium ${rbiAllowed ? "text-success" : "text-destructive"}`}>
              {rbiAllowed ? "Permitted (08:00–19:00 IST)" : "Blocked — Quiet Hours"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Outbound Nudges Blocked</p>
            <p className="mt-2 font-display text-2xl">{blockedCount}</p>
            <p className="mt-1 text-xs text-muted-foreground">Prevented wrong-contact & quiet-hour violations</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">Active Exception Holds</p>
            <p className="mt-2 font-display text-2xl">{exceptionCases.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Dispute, Hardship & Pending Verification</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground">HITL Learning Loop</p>
            <p className="mt-2 font-display text-2xl">
              {approvedCount} / {overriddenCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Approved vs Overridden recommendations</p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Guardrail Simulator */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="size-4 text-primary" />
              Live RBI Guardrail & Contact-Window Tester
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              {[7, 14, 21].map((hr) => (
                <Button
                  key={hr}
                  size="sm"
                  variant={simulatedHourIst === hr ? "default" : "outline"}
                  onClick={() => setSimulatedHourIst(hr)}
                >
                  Set Clock: {String(hr).padStart(2, "0")}:00 IST {hr >= 8 && hr < 19 ? "(OK)" : "(Blocked)"}
                </Button>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <Select value={testCaseId} onValueChange={setTestCaseId}>
                <SelectTrigger className="h-9 text-xs sm:col-span-2">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cases.map((c) => {
                    const cust = customers.find((x) => x.id === c.customerId);
                    return (
                      <SelectItem key={c.caseId} value={c.caseId}>
                        {c.caseId} — {cust?.name} ({c.status})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <Select value={testChannel} onValueChange={(v) => setTestChannel(v as typeof testChannel)}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SMS">SMS</SelectItem>
                  <SelectItem value="WhatsApp">WhatsApp</SelectItem>
                  <SelectItem value="Email">Email</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              size="sm"
              onClick={() => {
                const res = sendDigitalNudge(testCaseId, testChannel, "Compliance Guardrail Test Reminder");
                if (res.allowed) toast.success(`Allowed & sent ${testChannel} nudge to ${testCaseId}.`);
                else toast.error(`Blocked: ${res.reasons.join(" ")}`);
              }}
            >
              <Send className="mr-1.5 size-3.5" />
              Test Guardrail & Attempt Nudge
            </Button>

            <div className="rounded-md bg-muted/60 p-3 space-y-1 text-muted-foreground">
              <p>
                <strong>Active Policies:</strong> RBI Recovery Agent Circular (12 Aug 2022) · Calling window{" "}
                <code className="font-mono">08:00–19:00 IST</code> · Max <code className="font-mono">{MAX_CONTACTS_PER_WEEK}</code> nudges/week · Auto-suppress on Dispute, Hardship, Complaint & Verified/Pending Payment.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Exception Queues */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="size-4 text-primary" />
              Exception & Human Review Queue ({exceptionCases.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {exceptionCases.map((c) => {
              const cust = customers.find((x) => x.id === c.customerId);
              return (
                <div key={c.caseId} className="flex items-center justify-between gap-2 rounded-md border p-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {c.caseId} · {cust?.name ?? c.customerId}
                    </p>
                    <p className="truncate text-muted-foreground">
                      {c.classification.reason} ({c.classification.confidence}%) · {c.paymentState}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={c.status} />
                    <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                      <Link to="/cases" search={{ caseId: c.caseId }}>
                        Review
                      </Link>
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Immutable Audit Trail */}
      <Card className="overflow-x-auto">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4 text-primary" />
            Immutable Audit Trail ({filteredAudit.length} events)
          </CardTitle>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Filter case, actor, policy rule..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>Case</TableHead>
              <TableHead>Actor & Role</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>State Change</TableHead>
              <TableHead>Policy / Model / Override</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAudit.map((ev) => (
              <TableRow key={ev.id} className="text-xs">
                <TableCell className="whitespace-nowrap font-mono">{ev.timestamp}</TableCell>
                <TableCell className="font-mono font-semibold">{ev.caseId}</TableCell>
                <TableCell>
                  <p className="font-medium">{ev.actor}</p>
                  <p className="text-[11px] text-muted-foreground">{ev.role}</p>
                </TableCell>
                <TableCell>{ev.source}</TableCell>
                <TableCell>{ev.action}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {ev.beforeState} → <strong>{ev.afterState}</strong>
                </TableCell>
                <TableCell>
                  <p className="font-mono text-[11px] text-primary">{ev.policyRule ?? "—"}</p>
                  {ev.modelVersion && (
                    <p className="text-[11px] text-muted-foreground">
                      {ev.modelVersion} ({ev.confidence}%)
                    </p>
                  )}
                  {ev.overrideReason && (
                    <p className="text-[11px] text-muted-foreground">Note: {ev.overrideReason}</p>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
