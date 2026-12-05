import { describe, expect, it } from "vitest";
import { calcEmi, outstanding } from "../lib/loan-data";

describe("loan maths", () => {
  it("EMI for ₹10L at 10% over 12 months is ~₹87,916", () => {
    expect(Math.round(calcEmi(1_000_000, 10, 12))).toBe(87916);
  });
  it("zero-interest EMI is principal / months", () => {
    expect(calcEmi(120000, 0, 12)).toBe(10000);
  });
  it("outstanding is full amount before any EMI and zero after all", () => {
    const l = { amount: 500000, rate: 9, tenure: 24, paidEmis: 0 };
    expect(Math.round(outstanding(l))).toBe(500000);
    expect(outstanding({ ...l, paidEmis: 24 })).toBe(0);
  });
});
