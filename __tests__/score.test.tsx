import React from 'react';

import { KaapyScoreCard, KaapyScoreRow } from '../src/components/KaapyScoreCard';
import * as customerApi from '../src/customer/api';
import type { KaapyScore, ScoreEvent, ScoreStatement } from '../src/customer/api';
import { CustomerScoreScreen } from '../src/screens/customer/CustomerScoreScreen';
import { palette } from '../src/theme/theme';
import { makeNavigation, render } from '../test-utils/render';

jest.mock('../src/customer/api', () => ({
  ...jest.requireActual('../src/customer/api'),
  fetchScore: jest.fn(),
  restoreCustomerSession: jest.fn(),
}));

jest.setTimeout(30000);

const api = jest.mocked(customerApi);

function statement(overrides: Partial<ScoreStatement> = {}): ScoreStatement {
  return {
    due: 15000,
    // The next 1st, 00:00 IST: the last day to pay is 31 Dec.
    dueBy: '2026-12-31T18:30:00.000Z',
    kaapyDue: 5000,
    outcome: 'open',
    paid: 5000,
    period: '2026-12',
    shopsDue: 10000,
    ...overrides,
  };
}

function event(overrides: Partial<ScoreEvent> = {}): ScoreEvent {
  return {
    createdAt: '2026-12-01T00:10:00.000Z',
    delta: 3,
    due: 20000,
    id: 'e1',
    lateMonths: null,
    paid: 20000,
    period: '2026-11',
    scoreAfter: 78,
    type: 'on_time',
    ...overrides,
  };
}

function score(overrides: Partial<KaapyScore> = {}): KaapyScore {
  return { band: 'good', current: null, events: [], max: 100, overdue: null, score: 75, ...overrides };
}

beforeEach(() => {
  jest.clearAllMocks();
  api.restoreCustomerSession.mockResolvedValue(false);
  api.fetchScore.mockResolvedValue(score());
});

describe('Kaapy score row (Home)', () => {
  test('one line with the score and band; a tap opens the details', async () => {
    const onPress = jest.fn();
    const screen = await render(<KaapyScoreRow onPress={onPress} score={score({ band: 'excellent', score: 92 })} />, {
      withShop: false,
    });
    expect(screen.text()).toContain('Kaapy score 92 · Excellent');
    // No gauge on Home: that is on the score screen.
    expect(screen.text()).not.toContain('out of 100');
    await screen.press('Kaapy score 92 out of 100, Excellent');
    expect(onPress).toHaveBeenCalled();
  });

  test('shows what is overdue under the row', async () => {
    const screen = await render(
      <KaapyScoreRow onPress={jest.fn()} score={score({ overdue: { lateMonths: 1, pointsBack: 8, pointsLost: 10, remaining: 20000, since: '2026-11-01T00:00:00.000Z' } })} />,
      { withShop: false },
    );
    expect(screen.text()).toContain('Pay ₹200 to get 8 points back');
  });
});

describe('Kaapy score card', () => {
  test('the score, the band in its colour, and a tap opens the details', async () => {
    const onPress = jest.fn();
    const screen = await render(<KaapyScoreCard onPress={onPress} score={score({ band: 'excellent', score: 92 })} />, {
      withShop: false,
    });
    const text = screen.text();
    expect(text).toContain('Kaapy score');
    expect(text).toContain('92');
    expect(text).toContain('out of 100');
    expect(text).toContain('Excellent');
    const arcs = screen.root.findAll((node) => node.props.d && node.props.stroke === palette.accentDeep);
    expect(arcs.length).toBeGreaterThan(0);
    await screen.press('Kaapy score 92 out of 100, Excellent');
    expect(onPress).toHaveBeenCalled();
  });

  test('poor uses the danger red; overdue says what paying gives back', async () => {
    const screen = await render(
      <KaapyScoreCard
        score={score({
          band: 'poor',
          overdue: { lateMonths: 2, pointsBack: 21, pointsLost: 25, remaining: 20000, since: '2026-11-01T00:00:00.000Z' },
          score: 45,
        })}
      />,
      { withShop: false },
    );
    expect(screen.text()).toContain('Poor');
    expect(screen.text()).toContain('Pay ₹200 to get 21 points back');
    expect(screen.root.findAll((node) => node.props.d && node.props.stroke === palette.danger).length).toBeGreaterThan(0);
  });

  test('an open statement: this month, pay by, and how much is paid', async () => {
    const screen = await render(<KaapyScoreCard score={score({ current: statement() })} />, { withShop: false });
    expect(screen.text()).toContain('This month: pay ₹150 by 31 Dec');
    expect(screen.text()).toContain('₹50 of ₹150 paid');
  });

  test('no statement line when nothing is due', async () => {
    const screen = await render(
      <KaapyScoreCard score={score({ current: statement({ due: 0, outcome: 'nothing_due', paid: 0 }) })} />,
      { withShop: false },
    );
    expect(screen.text()).not.toContain('This month');
  });
});

const renderScreen = (navigation = makeNavigation()) =>
  render(<CustomerScoreScreen navigation={navigation} route={{} as any} />, { withShop: false });

describe('Kaapy score screen', () => {
  test('history: icons, delta pills, sentences, score after and date', async () => {
    api.fetchScore.mockResolvedValue(
      score({
        band: 'fair',
        current: statement(),
        events: [
          event({ createdAt: '2027-01-01T00:10:00.000Z', delta: 8, due: null, id: 'e4', lateMonths: 1, paid: null, period: null, scoreAfter: 73, type: 'recovered' }),
          event({ delta: -15, due: 20000, id: 'e3', lateMonths: 2, paid: 0, period: '2026-11', scoreAfter: 65, type: 'late' }),
          event({ createdAt: '2026-11-01T00:10:00.000Z', delta: -5, id: 'e2', lateMonths: 1, paid: 12000, period: '2026-10', scoreAfter: 80, type: 'partial' }),
          event({ createdAt: '2026-10-01T00:10:00.000Z', id: 'e1', period: '2026-09', scoreAfter: 85 }),
        ],
        score: 65,
      }),
    );
    const screen = await renderScreen();
    const text = screen.text();
    expect(text).toContain('65');
    expect(text).toContain('Fair');
    expect(text).toContain('How your score works');
    expect(text).toContain('Pay back on time: use at least half your limit');
    expect(text).toContain('up to ₹5,000');
    expect(text).toContain('December statement');
    expect(text).toContain('This month: pay ₹150 by 31 Dec');
    expect(text).toContain('Paid what was overdue: points back after 1 late month');
    expect(text).toContain('+8');
    expect(text).toContain('November statement not paid (2 months late in a row)');
    expect(text).toContain('−15');
    expect(text).toContain('Paid part of October statement');
    expect(text).toContain('₹120 of ₹200 paid');
    expect(text).toContain('Paid September statement in full');
    expect(text).toContain('+3');
    expect(text).toContain('Score 65 · 1 Dec');
    expect(text).not.toContain('Your score starts at 75');
  });

  test('empty state before any change; Pay opens the Pay screen', async () => {
    api.fetchScore.mockResolvedValue(score({ current: statement() }));
    const navigation = makeNavigation();
    const screen = await renderScreen(navigation);
    expect(screen.text()).toContain('Your score starts at 75.');
    await screen.pressButton('Pay');
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerPay');
  });

  test('credit limit: next step needs, running repayment, frozen note and changes', async () => {
    api.fetchScore.mockResolvedValue(
      score({
        events: [event({ delta: 2, due: null, id: 'g1', paid: null, period: null, scoreAfter: 77, type: 'good_cycle' })],
        limit: {
          cycle: {
            countsAfter: '2026-12-02T10:00:00.000Z',
            limitAtStart: 25000,
            minUse: 12500,
            payBy: '2026-12-31T10:00:00.000Z',
            peakUsed: 5000,
            startedAt: '2026-12-01T10:00:00.000Z',
          },
          frozenCycles: 1,
          goodCycles: 1,
          history: [
            { after: 25000, before: 10000, createdAt: '2026-11-20T10:00:00.000Z', freezeCycles: null, id: 'l2', reason: 'good_cycle' },
            { after: 10000, before: 25000, createdAt: '2026-11-01T00:10:00.000Z', freezeCycles: null, id: 'l1', reason: 'late_bill' },
          ],
          limit: 25000,
          max: 500000,
          next: {
            limit: 50000,
            requirements: [
              { have: 77, key: 'score', need: 78, ok: false },
              { have: 1, key: 'cycles', need: 2, ok: false },
              { have: 20, key: 'age', need: 14, ok: true },
            ],
          },
        },
        score: 77,
      }),
    );
    const screen = await renderScreen();
    const text = screen.text();
    expect(text).toContain('Your credit limit');
    expect(text).toContain('₹250 limit');
    expect(text).toContain('Up to ₹5,000');
    expect(text).toContain('Next: ₹500');
    expect(text).toContain('Kaapy score 78+ (now 77)');
    expect(text).toContain('On-time repayments: 1 of 2');
    expect(text).toContain('Kaapy account 14 days old (now 20)');
    expect(text).toContain('your next 1 on-time repayments');
    expect(text).toContain('use at least ₹125, keep it for 1 day or more, and pay everything back by 31 Dec');
    expect(text).toContain('Paid back on time · 20 Nov');
    expect(text).toContain('₹100 → ₹250');
    expect(text).toContain('Bill not paid · 1 Nov');
    expect(text).toContain('₹250 → ₹100');
    expect(text).toContain('Paid back on time');
    expect(text).toContain('+2');
  });

  test('credit limit at the top step', async () => {
    api.fetchScore.mockResolvedValue(
      score({ limit: { cycle: null, frozenCycles: 0, goodCycles: 12, history: [], limit: 500000, max: 500000, next: null } }),
    );
    const screen = await renderScreen();
    expect(screen.text()).toContain('₹5,000 limit');
    expect(screen.text()).toContain('You have the highest limit. Well done!');
  });

  test('a failed load offers Try again', async () => {
    api.fetchScore.mockRejectedValueOnce(new Error('Network Error'));
    const screen = await renderScreen();
    expect(screen.text()).not.toContain('How your score works');
    await screen.pressButton('Try again');
    expect(api.fetchScore).toHaveBeenCalledTimes(2);
    expect(screen.text()).toContain('How your score works');
  });
});
