import { t } from '../i18n';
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
