import { describe, expect, it } from "vitest";
import { seedCustomers, seedLoans } from "@/lib/loan-data";
import {
  allocateBestAgent,
  checkEthicalGuardrail,
  classifyBorrowerReason,
  evaluateCaseScoring,
  evaluateEmiFlexibility,
  isCollectionSuppressedByPayment,
  isLoanPaidConfirmed,
  maskPii,
  type FieldAgent,
  type RecoveryCase,
} from "@/lib/recovery-engine";

describe("Recover-IQ reasoning & guardrails", () => {
  it("classifies the 3 core demo journeys with evidence and review gates", () => {
    const salary = classifyBorrowerReason("My salary got delayed by 10 days due to payroll cycle shift.");
    expect(salary.reason).toBe("Salary Delay");
    expect(salary.confidence).toBeGreaterThanOrEqual(90);
    expect(salary.isVerified).toBe(false);

    const paid = classifyBorrowerReason("I already paid via UPI yesterday UTR 432198765432.");
    expect(paid.reason).toBe("Already Paid");
    expect(paid.requiresHumanReview).toBe(true);

    const dispute = classifyBorrowerReason("Late penalty of 3200 was charged twice, amount is wrong.");
    expect(dispute.reason).toBe("Disputed Amount");
    expect(dispute.requiresHumanReview).toBe(true);

    const unknown = classifyBorrowerReason("ok");
    expect(unknown.reason).toBe("Unknown");
    expect(unknown.requiresHumanReview).toBe(true);
  });

  it("enforces payment-truth gate: suppresses reminders early but confirms paid only on reconciliation", () => {
    expect(isCollectionSuppressedByPayment("Unpaid")).toBe(false);
    expect(isCollectionSuppressedByPayment("Provider Confirmed")).toBe(true);
    expect(isLoanPaidConfirmed("Provider Confirmed")).toBe(false);
    expect(isLoanPaidConfirmed("Settled")).toBe(false);
    expect(isLoanPaidConfirmed("Posted & Reconciled")).toBe(true);
  });

  it("evaluates Category A and Category B EMI flexibility with defined thresholds", () => {
    const catACust = seedCustomers.find((c) => c.id === "C1009")!;
    const catALoan = seedLoans.find((l) => l.id === "LN-25011")!;
    const catA = evaluateEmiFlexibility(catACust, catALoan, 610);
    expect(catA.category).toContain("Category A");
    expect(catA.eligible).toBe(true);
    expect(catA.maxDefermentPercent).toBe(40);

    const catBCust = seedCustomers.find((c) => c.id === "C1010")!;
    const catBLoan = seedLoans.find((l) => l.id === "LN-25012")!;
    const catB = evaluateEmiFlexibility(catBCust, catBLoan, 535, 2000);
    expect(catB.category).toContain("Category B");
    expect(catB.eligible).toBe(true);
    expect(catB.suggestedPartialPayNow).toBe(2000);
    expect(catB.carriedForwardPerMonth).toBe(catB.monthlyEmi - 2000);
  });

  it("enforces RBI 08:00-19:00 IST window, dispute holds, and payment holds", () => {
    const cust = seedCustomers[0]!;
    const loan = seedLoans[2]!;
    const cls = classifyBorrowerReason("Salary delayed till 15th");
    const scoring = evaluateCaseScoring({
      customer: cust,
      loan,
      dpd: 14,
      brokenPromises: 0,
      paymentState: "Unpaid",
      classification: cls,
      disputeActive: false,
      hardshipActive: false,
    });

    const baseCase: RecoveryCase = {
      caseId: "CASE-T1",
      loanId: loan.id,
      customerId: cust.id,
      dpd: 14,
      overdueAmount: 55000,
      status: "Open",
      reportedMessage: "Salary delayed",
      classification: cls,
      paymentState: "Unpaid",
      riskPriorityScore: scoring.riskPriorityScore,
      repaymentScore: scoring.repaymentScore,
      repaymentScoreFactors: scoring.repaymentScoreFactors,
      riskTier: scoring.riskTier,
      scoreFactors: scoring.scoreFactors,
      channel: scoring.channel,
      nextBestAction: cls.recommendedAction,
      managerDecision: "Pending Review",
      complaintActive: false,
      flexibility: {
        status: "None",
        category: "Category A (Higher-Income Disruption)",
        requestedMonths: 4,
        partialAmountNow: 25000,
        carriedForwardAmount: 25000,
        borrowerNote: "",
      },
      visits: [],
      communications: [],
      sourceSystem: "Test",
      lastUpdated: "2026-12-05",
    };

    expect(checkEthicalGuardrail(baseCase, 14, "WhatsApp").allowed).toBe(true);
    expect(checkEthicalGuardrail(baseCase, 21, "WhatsApp").allowed).toBe(false);
    expect(checkEthicalGuardrail({ ...baseCase, paymentState: "Provider Confirmed" }, 14, "SMS").allowed).toBe(false);
    expect(checkEthicalGuardrail({ ...baseCase, status: "Dispute Hold" }, 14, "SMS").allowed).toBe(false);
  });

  it("masks PII for Field Agents and allocates best city-matched agent", () => {
    expect(maskPii("ABCPS1234K", "pan", "Field Agent", true)).toBe("ABC****4K");
    expect(maskPii("ABCPS1234K", "pan", "Bank Administrator", true)).toBe("ABCPS1234K");

    const agents: FieldAgent[] = [
      { id: "A1", name: "Agent One", city: "Delhi", authorised: true, activeLoad: 1, maxCapacity: 5, qualityScore: 95 },
      { id: "A2", name: "Agent Two", city: "Mumbai", authorised: true, activeLoad: 2, maxCapacity: 5, qualityScore: 88 },
    ];
    expect(allocateBestAgent("Mumbai", agents)?.id).toBe("A2");
  });
});
