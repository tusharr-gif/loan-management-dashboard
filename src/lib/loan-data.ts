export type LoanStatus = "Pending" | "Active" | "Overdue" | "Closed";
export type LoanType = "Home" | "Personal" | "Business" | "Vehicle" | "Gold";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  pan: string;
  income: number; // monthly income in INR
  creditScore: number;
  joined: string;
}

export interface Loan {
  id: string;
  customerId: string;
  type: LoanType;
  amount: number;
  rate: number; // annual %
  tenure: number; // months
  startDate: string;
  paidEmis: number;
  status: LoanStatus;
}

export interface Payment {
  id: string;
  loanId: string;
  amount: number;
  date: string;
  mode: "UPI" | "NEFT" | "Cash" | "Cheque";
  utr?: string;
  verified?: boolean;
}

/** Monthly EMI with reducing balance: P·r·(1+r)^n / ((1+r)^n − 1). */
export function calcEmi(principal: number, annualRate: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = annualRate / 12 / 100;
  if (r === 0) return principal / months;
  const f = Math.pow(1 + r, months);
  return (principal * r * f) / (f - 1);
}

/** Principal still owed after `paid` EMIs. */
export function outstanding(loan: Pick<Loan, "amount" | "rate" | "tenure" | "paidEmis">): number {
  const { amount, rate, tenure, paidEmis } = loan;
  if (paidEmis >= tenure) return 0;
  const r = rate / 12 / 100;
  if (r === 0) return amount * (1 - paidEmis / tenure);
  const emi = calcEmi(amount, rate, tenure);
  const f = Math.pow(1 + r, paidEmis);
  return Math.max(0, amount * f - emi * ((f - 1) / r));
}

export const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export const inrShort = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  return inr(n);
};

export const seedCustomers: Customer[] = [
  { id: "C1001", name: "Rahul Sharma", phone: "98110 23456", email: "rahul.s@gmail.com", city: "Delhi", pan: "ABCPS1234K", income: 95000, creditScore: 782, joined: "2024-03-12" },
  { id: "C1002", name: "Priya Verma", phone: "98200 11223", email: "priya.v@gmail.com", city: "Mumbai", pan: "BPVPV5521L", income: 140000, creditScore: 810, joined: "2024-05-02" },
  { id: "C1003", name: "Amit Patel", phone: "99250 77881", email: "amit.patel@yahoo.com", city: "Ahmedabad", pan: "CKLPP8890M", income: 210000, creditScore: 745, joined: "2023-11-20" },
  { id: "C1004", name: "Sneha Iyer", phone: "98450 33221", email: "sneha.iyer@outlook.com", city: "Bengaluru", pan: "DMNPI4410Q", income: 120000, creditScore: 698, joined: "2025-01-15" },
  { id: "C1005", name: "Vikram Singh", phone: "98720 55667", email: "vikram.s@gmail.com", city: "Jaipur", pan: "EFGPS7781R", income: 16000, creditScore: 640, joined: "2025-04-08" },
  { id: "C1006", name: "Neha Gupta", phone: "98300 99887", email: "neha.g@gmail.com", city: "Kolkata", pan: "FGHPG3321T", income: 85000, creditScore: 765, joined: "2025-06-21" },
  { id: "C1007", name: "Arjun Reddy", phone: "98490 12121", email: "arjun.r@gmail.com", city: "Hyderabad", pan: "GHJPR6654U", income: 175000, creditScore: 801, joined: "2024-09-30" },
  { id: "C1008", name: "Meera Nair", phone: "98211 44509", email: "meera.nair@gmail.com", city: "Mumbai", pan: "HIJPM9120A", income: 72000, creditScore: 712, joined: "2024-07-18" },
  { id: "C1009", name: "Rohan Deshmukh", phone: "97650 88210", email: "rohan.d@gmail.com", city: "Mumbai", pan: "JKLPD4481B", income: 88000, creditScore: 760, joined: "2024-02-11" },
  { id: "C1010", name: "Kavita Yadav", phone: "98910 31044", email: "kavita.y@gmail.com", city: "Delhi", pan: "LMNPY2209C", income: 14500, creditScore: 625, joined: "2025-02-05" },
  { id: "C1011", name: "Suresh Kamble", phone: "98330 76112", email: "suresh.k@gmail.com", city: "Mumbai", pan: "NPQPK5518D", income: 42000, creditScore: 590, joined: "2024-08-19" },
];

export const seedLoans: Loan[] = [
  { id: "LN-24001", customerId: "C1001", type: "Home", amount: 4500000, rate: 8.6, tenure: 240, startDate: "2024-04-01", paidEmis: 20, status: "Active" },
  { id: "LN-24002", customerId: "C1002", type: "Personal", amount: 600000, rate: 11.5, tenure: 36, startDate: "2024-06-10", paidEmis: 17, status: "Active" },
  { id: "LN-24003", customerId: "C1003", type: "Business", amount: 2500000, rate: 12.2, tenure: 60, startDate: "2023-12-05", paidEmis: 22, status: "Overdue" },
  { id: "LN-25004", customerId: "C1004", type: "Vehicle", amount: 900000, rate: 9.4, tenure: 60, startDate: "2025-02-01", paidEmis: 9, status: "Overdue" },
  { id: "LN-25005", customerId: "C1005", type: "Gold", amount: 250000, rate: 10.0, tenure: 12, startDate: "2025-05-01", paidEmis: 6, status: "Overdue" },
  { id: "LN-25006", customerId: "C1006", type: "Personal", amount: 400000, rate: 12.0, tenure: 24, startDate: "2025-12-01", paidEmis: 0, status: "Pending" },
  { id: "LN-23007", customerId: "C1007", type: "Vehicle", amount: 700000, rate: 9.0, tenure: 36, startDate: "2023-01-01", paidEmis: 36, status: "Closed" },
  { id: "LN-25008", customerId: "C1007", type: "Home", amount: 6800000, rate: 8.4, tenure: 300, startDate: "2025-08-01", paidEmis: 3, status: "Active" },
  { id: "LN-25009", customerId: "C1002", type: "Business", amount: 1500000, rate: 13.0, tenure: 48, startDate: "2025-12-02", paidEmis: 0, status: "Pending" },
  { id: "LN-25010", customerId: "C1008", type: "Personal", amount: 350000, rate: 12.5, tenure: 36, startDate: "2024-08-01", paidEmis: 14, status: "Overdue" },
  { id: "LN-25011", customerId: "C1009", type: "Personal", amount: 1000000, rate: 11.5, tenure: 48, startDate: "2024-03-01", paidEmis: 19, status: "Overdue" },
  { id: "LN-25012", customerId: "C1010", type: "Business", amount: 235000, rate: 13.5, tenure: 36, startDate: "2025-03-01", paidEmis: 8, status: "Overdue" },
  { id: "LN-25014", customerId: "C1011", type: "Vehicle", amount: 540000, rate: 11.8, tenure: 36, startDate: "2024-09-01", paidEmis: 11, status: "Overdue" },
];

export const seedPayments: Payment[] = [
  { id: "P9001", loanId: "LN-24001", amount: 39337, date: "2026-12-01", mode: "NEFT", utr: "NEFT2612019912", verified: true },
  { id: "P9002", loanId: "LN-24002", amount: 19785, date: "2026-11-30", mode: "UPI", utr: "UPI2611304421", verified: true },
  { id: "P9003", loanId: "LN-25004", amount: 18862, date: "2026-10-28", mode: "UPI", utr: "UPI2610281180", verified: true },
  { id: "P9004", loanId: "LN-25008", amount: 54178, date: "2026-11-27", mode: "NEFT", utr: "NEFT2611277721", verified: true },
  { id: "P9005", loanId: "LN-24003", amount: 55834, date: "2026-10-05", mode: "Cheque", utr: "CHQ2610053310", verified: true },
];
