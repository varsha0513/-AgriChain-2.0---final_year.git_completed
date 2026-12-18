const LoanOffer = require('../../models/LoanOffer');
const { termsHashForOffer } = require('../../services/financeLoanService');

const baseOffer = {
  application: '507f1f77bcf86cd799439011',
  financier: '507f1f77bcf86cd799439012',
  farmer: '507f1f77bcf86cd799439013',
  amountPaise: 10000000,
  annualInterestRateBps: 1200,
  durationMonths: 12,
  repaymentFrequency: 'Monthly',
  interestMethod: 'ReducingBalance',
  processingFeePaise: 0,
  quote: {
    totalInterestPaise: 650000,
    totalRepaymentPaise: 10650000,
  },
};

describe('Phase 6 automatic repayment backend terms', () => {
  test('keeps the legacy terms hash version for zero basis points', () => {
    const legacyHash = termsHashForOffer(baseOffer);
    const zeroHash = termsHashForOffer({ ...baseOffer, autoRepaymentBps: 0 });

    expect(zeroHash).toBe(legacyHash);
  });

  test('binds nonzero automatic repayment basis points into the terms hash', () => {
    const baseHash = termsHashForOffer(baseOffer);
    const autoHash = termsHashForOffer({ ...baseOffer, autoRepaymentBps: 2500 });
    const otherHash = termsHashForOffer({ ...baseOffer, autoRepaymentBps: 3000 });

    expect(autoHash).not.toBe(baseHash);
    expect(autoHash).not.toBe(otherHash);
  });

  test('rejects offer basis points outside the 0-10000 range', () => {
    const invalid = new LoanOffer({ ...baseOffer, autoRepaymentBps: 10001 });
    const error = invalid.validateSync();
    expect(error.errors.autoRepaymentBps).toBeDefined();

    const valid = new LoanOffer({ ...baseOffer, autoRepaymentBps: 10000 });
    expect(valid.validateSync()?.errors?.autoRepaymentBps).toBeUndefined();
  });
});
