import { createContext, useContext, useState, type ReactNode } from "react";
import { seedCustomers, seedLoans, seedPayments, calcEmi, type Customer, type Loan, type Payment } from "@/lib/loan-data";

interface Store {
  customers: Customer[];
  loans: Loan[];
  payments: Payment[];
  addCustomer: (c: Omit<Customer, "id" | "joined">) => void;
  addLoan: (l: Omit<Loan, "id" | "paidEmis" | "status" | "startDate">) => void;
  setStatus: (id: string, status: Loan["status"]) => void;
  recordPayment: (loanId: string, mode: Payment["mode"]) => void;
}

const Ctx = createContext<Store | null>(null);
const today = () => new Date().toISOString().slice(0, 10);

export function LoanStoreProvider({ children }: { children: ReactNode }) {
  const [customers, setCustomers] = useState(seedCustomers);
  const [loans, setLoans] = useState(seedLoans);
  const [payments, setPayments] = useState(seedPayments);

  const store: Store = {
    customers, loans, payments,
    addCustomer: (c) =>
      setCustomers((p) => [...p, { ...c, id: `C${1001 + p.length}`, joined: today() }]),
    addLoan: (l) =>
      setLoans((p) => [{ ...l, id: `LN-26${String(p.length + 1).padStart(3, "0")}`, paidEmis: 0, status: "Pending", startDate: today() }, ...p]),
    setStatus: (id, status) => setLoans((p) => p.map((l) => (l.id === id ? { ...l, status } : l))),
    recordPayment: (loanId, mode) => {
      const loan = loans.find((l) => l.id === loanId);
      if (!loan) return;
      const paid = loan.paidEmis + 1;
      setLoans((p) => p.map((l) => (l.id === loanId ? { ...l, paidEmis: paid, status: paid >= l.tenure ? "Closed" : "Active" } : l)));
      setPayments((p) => [{ id: `P${9001 + p.length}`, loanId, amount: Math.round(calcEmi(loan.amount, loan.rate, loan.tenure)), date: today(), mode }, ...p]);
    },
  };
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useLoanStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useLoanStore outside provider");
  return s;
}
