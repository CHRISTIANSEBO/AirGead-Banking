import { describe, it, expect } from 'vitest'
import {
  calcNoDeposit,
  calcWithDeposit,
  calculate,
  getMilestones,
  formatCompact,
  formatCurrency,
} from './calculator'
import type { InvestmentParams } from '../types'

describe('calcNoDeposit', () => {
  it('compounds annually without contributions', () => {
    const records = calcNoDeposit({
      initialInvestment: 1000,
      monthlyDeposit: 0,
      annualInterestRate: 10,
      years: 3,
    })

    expect(records).toHaveLength(3)
    expect(records[0]).toEqual({ year: 1, balance: 1100, interestEarned: 100 })
    expect(records[1]).toEqual({ year: 2, balance: 1210, interestEarned: 110 })
    expect(records[2]).toEqual({ year: 3, balance: 1331, interestEarned: 121 })
  })

  it('leaves the balance untouched at a 0% rate', () => {
    const records = calcNoDeposit({
      initialInvestment: 5000,
      monthlyDeposit: 0,
      annualInterestRate: 0,
      years: 2,
    })

    expect(records.map(r => r.balance)).toEqual([5000, 5000])
    expect(records.map(r => r.interestEarned)).toEqual([0, 0])
  })

  it('ignores the monthly deposit entirely', () => {
    const withMonthly = calcNoDeposit({
      initialInvestment: 2000,
      monthlyDeposit: 500,
      annualInterestRate: 5,
      years: 4,
    })
    const withoutMonthly = calcNoDeposit({
      initialInvestment: 2000,
      monthlyDeposit: 0,
      annualInterestRate: 5,
      years: 4,
    })

    expect(withMonthly).toEqual(withoutMonthly)
  })

  it('returns an empty array for a zero-year horizon', () => {
    expect(
      calcNoDeposit({
        initialInvestment: 1000,
        monthlyDeposit: 0,
        annualInterestRate: 5,
        years: 0,
      }),
    ).toEqual([])
  })
})

describe('calcWithDeposit', () => {
  it('applies monthly contributions and monthly compounding', () => {
    const records = calcWithDeposit({
      initialInvestment: 1000,
      monthlyDeposit: 100,
      annualInterestRate: 12,
      years: 1,
    })

    expect(records).toHaveLength(1)
    // Expected values derived from the reference monthly-compounding algorithm.
    expect(records[0].year).toBe(1)
    expect(records[0].balance).toBeCloseTo(2407.7578344648637, 6)
    expect(records[0].interestEarned).toBeCloseTo(207.7578344648639, 6)
  })

  it('adds contributions without interest at a 0% rate', () => {
    const records = calcWithDeposit({
      initialInvestment: 0,
      monthlyDeposit: 50,
      annualInterestRate: 0,
      years: 1,
    })

    // 12 deposits of $50, no interest.
    expect(records[0].balance).toBe(600)
    expect(records[0].interestEarned).toBe(0)
  })

  it('always grows at least as fast as the no-deposit path for positive inputs', () => {
    const params: InvestmentParams = {
      initialInvestment: 1000,
      monthlyDeposit: 200,
      annualInterestRate: 7,
      years: 10,
    }
    const noDep = calcNoDeposit(params)
    const withDep = calcWithDeposit(params)

    for (let i = 0; i < params.years; i++) {
      expect(withDep[i].balance).toBeGreaterThan(noDep[i].balance)
    }
  })
})

describe('calculate', () => {
  it('bundles both projections together', () => {
    const params: InvestmentParams = {
      initialInvestment: 1000,
      monthlyDeposit: 100,
      annualInterestRate: 5,
      years: 3,
    }
    const results = calculate(params)

    expect(results.noDeposit).toEqual(calcNoDeposit(params))
    expect(results.withDeposit).toEqual(calcWithDeposit(params))
  })
})

describe('getMilestones', () => {
  it('reports the first year each milestone is reached', () => {
    const results = calculate({
      initialInvestment: 5000,
      monthlyDeposit: 500,
      annualInterestRate: 8,
      years: 40,
    })
    const milestones = getMilestones(results)

    const tenK = milestones.find(m => m.amount === 10_000)
    expect(tenK).toBeDefined()
    expect(tenK!.yearWithDeposit).not.toBeNull()
    // The with-deposit path should reach each milestone no later than the
    // no-deposit path (if the latter reaches it at all).
    for (const m of milestones) {
      if (m.yearNoDeposit !== null && m.yearWithDeposit !== null) {
        expect(m.yearWithDeposit).toBeLessThanOrEqual(m.yearNoDeposit)
      }
    }
  })

  it('omits milestones that are never reached', () => {
    const results = calculate({
      initialInvestment: 100,
      monthlyDeposit: 10,
      annualInterestRate: 1,
      years: 2,
    })
    const milestones = getMilestones(results)

    // Nothing here gets anywhere near $10K, so the list should be empty.
    expect(milestones).toEqual([])
  })

  it('keeps milestones sorted by amount with correct labels', () => {
    const results = calculate({
      initialInvestment: 50_000,
      monthlyDeposit: 2000,
      annualInterestRate: 9,
      years: 40,
    })
    const milestones = getMilestones(results)

    const amounts = milestones.map(m => m.amount)
    const sorted = [...amounts].sort((a, b) => a - b)
    expect(amounts).toEqual(sorted)

    const millionMilestone = milestones.find(m => m.amount === 1_000_000)
    if (millionMilestone) {
      expect(millionMilestone.label).toBe('$1M')
    }
  })
})

describe('formatCompact', () => {
  it('formats millions with two decimals and an M suffix', () => {
    expect(formatCompact(1_200_000)).toBe('$1.20M')
    expect(formatCompact(2_500_000)).toBe('$2.50M')
  })

  it('formats thousands with one decimal and a K suffix', () => {
    expect(formatCompact(1_500)).toBe('$1.5K')
    expect(formatCompact(450_000)).toBe('$450.0K')
  })

  it('formats sub-thousand values with two decimals and no suffix', () => {
    expect(formatCompact(999.5)).toBe('$999.50')
    expect(formatCompact(0)).toBe('$0.00')
  })

  it('treats the boundary values by the correct bracket', () => {
    expect(formatCompact(1_000)).toBe('$1.0K')
    expect(formatCompact(1_000_000)).toBe('$1.00M')
  })
})

describe('formatCurrency', () => {
  it('formats with a dollar sign, grouping, and two decimals', () => {
    expect(formatCurrency(1234567.89)).toBe('$1,234,567.89')
    expect(formatCurrency(0)).toBe('$0.00')
  })

  it('rounds to the nearest cent', () => {
    expect(formatCurrency(10.005)).toBe('$10.01')
  })
})
