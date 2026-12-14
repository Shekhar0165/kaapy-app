import { apiRequest } from './client';
import type { LedgerEntryType } from '../theme/theme';

export type ReportPeriod = 'today' | 'month' | 'all';

export type BalanceReport = {
  period: ReportPeriod;
  periodStart: string | null;
  periodEnd: string;
  /** Server time the report was built (UTC ISO). */
  generatedAt: string;
  /** All money below is integer paise. */
  totalDue: number;
  totalAdvance: number;
  customersWithDue: number;
  totalCustomers: number;
  given: number;
  received: number;
  givenCount: number;
  receivedCount: number;
  topDebtors: { customerId: string; name: string; balance: number }[];
  recent: {
    id: string;
    customerId: string;
    customerName: string;
    type: LedgerEntryType;
    amount: number;
    createdAt: string;
  }[];
};

export function fetchBalanceReport(period: ReportPeriod): Promise<BalanceReport> {
  return apiRequest<BalanceReport>('/reports/balance', { params: { period } });
}
