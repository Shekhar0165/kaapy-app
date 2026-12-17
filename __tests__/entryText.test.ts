import { customerEntryTitle, shopEntryTitle } from '../src/utils/entryText';
import type { LedgerEntryType } from '../src/theme/theme';

const TYPES: LedgerEntryType[] = ['gave', 'got', 'interest', 'kaapy_paid', 'paid_online', 'wallet_paid', 'to_wallet'];

describe('entry titles', () => {
  test('every type has a finished title on both sides (no {{placeholder}} left)', () => {
    for (const type of TYPES) {
      expect(shopEntryTitle(type)).not.toMatch(/\{\{|\}\}/);
      expect(customerEntryTitle(type)).not.toMatch(/\{\{|\}\}/);
    }
  });

  test('extra cash moved to the Kaapy wallet', () => {
    expect(shopEntryTitle('to_wallet')).toBe("Saved in customer's Kaapy wallet");
    expect(customerEntryTitle('to_wallet')).toBe('Added to your Kaapy wallet');
  });
});
