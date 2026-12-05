import { describe, expect, it } from "vitest";
import {
  answerPortalQuestion,
  explainRoute,
  formatAuditEventForVoice,
  type PortalLiveContext,
} from "@/lib/voice-assistant";

const ctx: PortalLiveContext = {
  pathname: "/cases",
  role: "Collection Manager",
  activeCases: 7,
  holdsCount: 3,
  pendingReviews: 4,
  offlineQueueCount: 1,
  simulatedHourIst: 14,
};

describe("Bilingual Voice Co-Pilot & Action Narrator", () => {
  it("explains the active route in both English and Hindi", () => {
    const en = explainRoute(ctx, "en");
    const hi = explainRoute(ctx, "hi");
    expect(en).toContain("Unified Recovery Case Workspace");
    expect(en).toContain("7 active cases");
    expect(hi).toContain("यूनिफाइड रिकवरी केस वर्कस्पेस");
    expect(hi).toContain("7 सक्रिय केस");
  });

  it("answers Payment-Truth and RBI questions in English and Hindi", () => {
    const enPay = answerPortalQuestion("How does payment truth gate work?", "en", ctx);
    const hiRbi = answerPortalQuestion("RBI नियम समझाओ", "hi", ctx);
    expect(enPay).toContain("Posted and Reconciled");
    expect(hiRbi).toContain("सुबह 8 बजे से शाम 7 बजे");
  });

  it("formats live audit events for voice notification popups", () => {
    const blocked = formatAuditEventForVoice(
      {
        id: "AUD-1",
        timestamp: "2026-12-06 00:00",
        caseId: "CASE-102",
        actor: "Guardrail Engine",
        role: "Collection Manager",
        source: "Guardrail Engine",
        action: "BLOCKED outbound SMS reminder",
        beforeState: "Open",
        afterState: "Suppressed",
        policyRule: "BLOCKED: RBI Quiet Hours",
      },
      "hi",
    );
    expect(blocked).toContain("CASE-102");
    expect(blocked).toContain("ब्लॉक");
  });
});
