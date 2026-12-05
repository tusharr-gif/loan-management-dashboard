import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import {
  Award,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader, StatusBadge } from "@/components/app-shell";
import { EmiScorePill } from "@/components/emi-score-card";
import { useLoanStore } from "@/components/loan-store";
import { inr } from "@/lib/loan-data";
import { computeAgentLeaderboard, maskPii, type FieldVisit } from "@/lib/recovery-engine";

export const Route = createFileRoute("/field-agent")({
  head: () => ({ meta: [{ title: "Field Agent App — Recover-IQ" }] }),
  component: FieldAgentWorkspace,
});

const OUTCOMES: FieldVisit["outcome"][] = [
  "Contacted - Promise Taken",
  "Contacted - Payment Collected",
  "Borrower Unavailable",
  "Dispute Raised",
  "Address Stale",
];

function FieldAgentWorkspace() {
  const {
    role,
    unmaskPii,
    isOffline,
    setIsOffline,
    offlineQueue,
    syncOfflineQueue,
    agents,
    cases,
    customers,
    auditLog,
    logFieldVisit,
  } = useLoanStore();

  const [agentId, setAgentId] = useState(agents[0]?.id ?? "AG-01");
  const [activeCaseId, setActiveCaseId] = useState<string>("");
  const [outcome, setOutcome] = useState<FieldVisit["outcome"]>("Contacted - Promise Taken");
  const [notes, setNotes] = useState("");
  const [repeatReason, setRepeatReason] = useState("");
  const [collectedAmt, setCollectedAmt] = useState("");

  const currentAgent = agents.find((a) => a.id === agentId) ?? agents[0];
  const myCases = [...cases]
    .filter((c) => c.assignedAgentId === agentId && c.status !== "Resolved")
    .sort((a, b) => b.riskPriorityScore - a.riskPriorityScore);

  const selectedCase = myCases.find((c) => c.caseId === activeCaseId) ?? myCases[0];
  const selectedCustomer = selectedCase ? customers.find((x) => x.id === selectedCase.customerId) : undefined;
  const leaderboard = computeAgentLeaderboard(agents, cases, auditLog);
  const needsRepeatReason = (selectedCase?.visits.length ?? 0) > 0;

  const handleLogVisit = () => {
    if (!selectedCase || !currentAgent) return;
    if (needsRepeatReason && !repeatReason.trim()) {
      toast.error("Repeat visit requires a valid justification reason.");
      return;
    }
    const res = logFieldVisit(
      selectedCase.caseId,
      currentAgent.id,
      outcome,
      notes || "Field check completed per approved purpose.",
      needsRepeatReason ? repeatReason : undefined,
      outcome === "Contacted - Payment Collected"
        ? Number(collectedAmt) || selectedCase.overdueAmount
        : undefined,
    );
    if (res.queuedOffline) toast.warning(res.message);
    else toast.success(res.message);
    setNotes("");
    setRepeatReason("");
    setCollectedAmt("");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Mobile-First Field Agent Workspace"
        subtitle="Prioritised territory worklist · Offline sync queue · Real-data agent leaderboard"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger className="h-9 w-52 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {agents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} ({a.city})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant={isOffline ? "destructive" : "outline"}
              onClick={() => {
                setIsOffline(!isOffline);
                toast.info(!isOffline ? "Offline mode enabled — visits will queue locally." : "Back online.");
              }}
            >
              {isOffline ? <WifiOff className="mr-1.5 size-4" /> : <Wifi className="mr-1.5 size-4" />}
              {isOffline ? "Offline Mode" : "Online"}
            </Button>
            {offlineQueue.length > 0 && (
              <Button
                size="sm"
                onClick={() => {
                  if (isOffline) setIsOffline(false);
                  const synced = syncOfflineQueue();
                  toast.success(`Synced ${synced} offline visit(s) idempotently to shared case timeline.`);
                }}
              >
                <RefreshCw className="mr-1.5 size-4" />
                Sync Queue ({offlineQueue.length})
              </Button>
            )}
          </div>
        }
      />

      <Tabs defaultValue="worklist">
        <TabsList>
          <TabsTrigger value="worklist">
            <Smartphone className="mr-1.5 size-3.5" />
            My Worklist ({myCases.length})
          </TabsTrigger>
          <TabsTrigger value="leaderboard">
            <Award className="mr-1.5 size-3.5" />
            Agent Leaderboard (Verified Data)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="worklist" className="mt-4 space-y-4">
          {offlineQueue.length > 0 && (
            <Card className="border-warning/50 bg-warning/10">
              <CardContent className="p-4 text-xs">
                <p className="font-semibold text-foreground">
                  Pending Offline Sync Queue ({offlineQueue.length} item(s))
                </p>
                <ul className="mt-1.5 space-y-1 text-muted-foreground">
                  {offlineQueue.map((q) => (
                    <li key={q.id}>
                      • {q.caseId} — {q.outcome} ({q.timestamp}) · Key: <span className="font-mono">{q.idempotencyKey}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Worklist cards */}
            <div className="space-y-3 lg:col-span-5">
              {myCases.length === 0 && (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    No active field cases assigned to {currentAgent?.name}.
                  </CardContent>
                </Card>
              )}
              {myCases.map((c) => {
                const cust = customers.find((x) => x.id === c.customerId);
                const selected = c.caseId === selectedCase?.caseId;
                return (
                  <Card
                    key={c.caseId}
                    onClick={() => setActiveCaseId(c.caseId)}
                    className={`cursor-pointer transition-colors ${selected ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}
                  >
                    <CardContent className="p-4 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold">{c.caseId}</span>
                        <div className="flex gap-1.5">
                          <StatusBadge status={c.status} />
                          <StatusBadge status={c.riskTier} />
                        </div>
                      </div>
                      <p className="mt-1.5 font-semibold">{cust?.name ?? c.customerId}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="size-3" />
                        {cust?.city} · {c.dpd} DPD · {inr(c.overdueAmount)} due
                      </p>
                      <p className="mt-2 rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
                        Reason: <strong>{c.classification.reason}</strong> · Visits: {c.visits.length}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Mobile visit logger */}
            <Card className="lg:col-span-7">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {selectedCase
                    ? `Log Visit / Field Action — ${selectedCase.caseId} (${selectedCustomer?.name})`
                    : "Select a case"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {selectedCase && selectedCustomer && (
                  <>
                    <div className="grid gap-2 rounded-lg border bg-muted/40 p-3 sm:grid-cols-2">
                      <p>
                        <strong>Masked Contact:</strong> {maskPii(selectedCustomer.phone, "phone", "Field Agent", unmaskPii)}
                      </p>
                      <p>
                        <strong>Payment State:</strong> <StatusBadge status={selectedCase.paymentState} />
                      </p>
                      <p className="flex items-center gap-1.5">
                        <strong>EMI Credit Score:</strong>
                        <EmiScorePill
                          score={selectedCase.repaymentScore}
                          factors={selectedCase.repaymentScoreFactors}
                          sourceLabel={selectedCase.caseId}
                        />
                      </p>
                      <p>
                        <strong>Approved Purpose:</strong> {selectedCase.nextBestAction}
                      </p>
                    </div>

                    {selectedCase.status === "Dispute Hold" || selectedCase.paymentState === "Provider Confirmed" ? (
                      <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                        <strong>Hold Active ({selectedCase.status}):</strong> Ordinary collection pressure is paused. Only dispute verification or non-intrusive status checks are permitted.
                      </div>
                    ) : null}

                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs">Visit / Contact Outcome</Label>
                        <Select value={outcome} onValueChange={(v) => setOutcome(v as FieldVisit["outcome"])}>
                          <SelectTrigger className="mt-1 h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {OUTCOMES.map((o) => (
                              <SelectItem key={o} value={o}>
                                {o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {outcome === "Contacted - Payment Collected" && (
                        <div>
                          <Label className="text-xs">Collected Amount (₹) — Marked Pending Verification</Label>
                          <Input
                            type="number"
                            placeholder={String(selectedCase.overdueAmount)}
                            value={collectedAmt}
                            onChange={(e) => setCollectedAmt(e.target.value)}
                            className="mt-1 h-9 text-xs"
                          />
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            PS Rule: Case stays &apos;Pending Payment Verification&apos; until payment gateway confirms settlement.
                          </p>
                        </div>
                      )}

                      {needsRepeatReason && (
                        <div>
                          <Label className="text-xs text-destructive">
                            Repeat Visit Justification Required (Previous visits: {selectedCase.visits.length})
                          </Label>
                          <Input
                            placeholder="Why is a repeat physical visit necessary?"
                            value={repeatReason}
                            onChange={(e) => setRepeatReason(e.target.value)}
                            className="mt-1 h-9 text-xs"
                          />
                        </div>
                      )}

                      <div>
                        <Label className="text-xs">Visit Notes & Evidence</Label>
                        <Input
                          placeholder="e.g. Borrower confirmed salary credit date..."
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="mt-1 h-9 text-xs"
                        />
                      </div>

                      <Button onClick={handleLogVisit} className="w-full sm:w-auto">
                        <CheckCircle2 className="mr-1.5 size-4" />
                        {isOffline ? "Save to Offline Queue" : "Log Visit to Shared Case"}
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="leaderboard" className="mt-4">
          <Card className="overflow-x-auto">
            <CardHeader>
              <CardTitle className="text-base">
                Field Agent Performance Leaderboard (Computed Directly from Verified Actions & Compliance)
              </CardTitle>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rank</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Territory</TableHead>
                  <TableHead className="text-right">Assigned</TableHead>
                  <TableHead className="text-right">Visits Logged</TableHead>
                  <TableHead className="text-right">Verified Resolutions</TableHead>
                  <TableHead className="text-right">Promises Kept</TableHead>
                  <TableHead className="text-right">Quality Score</TableHead>
                  <TableHead className="text-right">Composite</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leaderboard.map((row, idx) => (
                  <TableRow key={row.agent.id}>
                    <TableCell className="font-mono font-semibold">#{idx + 1}</TableCell>
                    <TableCell>
                      <p className="font-medium">{row.agent.name}</p>
                      <p className="text-xs text-muted-foreground">{row.agent.id} · Authorised</p>
                    </TableCell>
                    <TableCell>{row.agent.city}</TableCell>
                    <TableCell className="text-right">{row.assignedCases}</TableCell>
                    <TableCell className="text-right">{row.visitsLogged}</TableCell>
                    <TableCell className="text-right font-medium text-success">{row.verifiedResolutions}</TableCell>
                    <TableCell className="text-right">{row.promisesKept}</TableCell>
                    <TableCell className="text-right">{row.agent.qualityScore}%</TableCell>
                    <TableCell className="text-right font-mono font-semibold">{row.compositeScore}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
