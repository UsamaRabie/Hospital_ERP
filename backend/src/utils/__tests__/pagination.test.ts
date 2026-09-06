import { describe, it, expect } from 'vitest';
import { parsePagination, paginationMeta, DEFAULT_LIMIT, MAX_LIMIT } from '../pagination';

describe('parsePagination', () => {
  it('applies defaults when params are missing', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: DEFAULT_LIMIT, skip: 0 });
  });

  it('accepts valid input', () => {
    expect(parsePagination({ page: '3', limit: '25' })).toEqual({ page: 3, limit: 25, skip: 50 });
  });

  it('clamps negative, zero, NaN and non-numeric input', () => {
    expect(parsePagination({ page: '-5', limit: '10' }).page).toBe(1);
    expect(parsePagination({ page: '0', limit: '10' }).page).toBe(1);
    expect(parsePagination({ page: 'abc', limit: '10' }).page).toBe(1);
    expect(parsePagination({ page: '2', limit: 'xyz' }).limit).toBe(DEFAULT_LIMIT);
    expect(parsePagination({ page: '2', limit: '-1' }).limit).toBe(DEFAULT_LIMIT);
  });

  it('caps oversized limits', () => {
    const result = parsePagination({ page: '1', limit: '100000' });
    expect(result.limit).toBe(MAX_LIMIT);
    expect(MAX_LIMIT).toBeLessThanOrEqual(100);
  });

  it('floors fractional pages', () => {
    expect(parsePagination({ page: '2.9', limit: '10' }).page).toBe(2);
  });

  it('computes correct skip for deep pages', () => {
    expect(parsePagination({ page: '7', limit: '20' }).skip).toBe(120);
  });
});

describe('paginationMeta', () => {
  it('builds response metadata', () => {
    const p = parsePagination({ page: '2', limit: '20' });
    expect(paginationMeta(p, 95)).toEqual({ page: 2, limit: 20, total: 95, pages: 5 });
  });

  it('handles zero results without division errors', () => {
    const p = parsePagination({ page: '1', limit: '20' });
    expect(paginationMeta(p, 0).pages).toBe(0);
  });
});
