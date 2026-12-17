import { t } from '../i18n';
import type { RecordDetails, RelatedRecord } from '../api/history';
import type { LedgerEntryType } from '../theme/theme';

/** The entry's title as the shop sees it. */
export function shopEntryTitle(type: LedgerEntryType): string {
  switch (type) {
    case 'gave':
      return t('entry.youGave');
    case 'got':
      return t('entry.youGot');
    case 'interest':
      return t('entry.interest');
    case 'kaapy_paid':
      return t('entry.kaapyPaid');
    case 'paid_online':
      return t('entry.paidOnline');
    case 'wallet_paid':
      return t('entry.walletPaid');
    case 'to_wallet':
      return t('entry.movedToWallet');
  }
}

/** The entry's title as the customer sees it. */
export function customerEntryTitle(type: LedgerEntryType): string {
  switch (type) {
    case 'gave':
      return t('customerKhata.youTook');
    case 'got':
      return t('customerKhata.youPaid');
    case 'interest':
      return t('customerKhata.interest');
    case 'kaapy_paid':
      return t('customerKhata.kaapyPaid');
    case 'paid_online':
      return t('customerKhata.paidOnline');
    case 'wallet_paid':
      return t('customerKhata.walletPaid');
    case 'to_wallet':
      return t('customerKhata.toWallet');
  }
}

/** Who is looking: the shop or the customer (picks the words). */
export type TransactionViewer = 'shop' | 'customer';

/** What the record was, in the viewer's words ("You gave", "You took", "You paid online"...). */
export function recordTitle(
  record: { source: RelatedRecord['source']; type?: RelatedRecord['type']; bank?: RecordDetails['bank'] },
  viewer: TransactionViewer,
): string {
  switch (record.source) {
    case 'entry':
      if (!record.type) return t('history.title');
      return viewer === 'shop' ? shopEntryTitle(record.type) : customerEntryTitle(record.type);
    case 'payment':
      return t('customerKhata.paidOnline');
    case 'withdrawal':
      return record.bank
        ? t('history.withdrawalTo', { bank: record.bank.bankName, last4: record.bank.accountNumberLast4 })
        : t('withdraw.title');
    case 'cash_out':
      return t('history.cashOut');
  }
}
