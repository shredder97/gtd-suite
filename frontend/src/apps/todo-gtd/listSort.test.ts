import { describe, expect, it } from 'vitest';
import { sortOptions, sortTodos, type ListSort } from './listSort';
import type { Todo } from './types';

const todo = (id: number, due_date: string | null, star = false) => ({ id, due_date, star }) as Todo;
const ITEMS = [
  todo(1, null),
  todo(2, '2026-12-30'),
  todo(3, '2026-12-01', true),
  todo(4, null, true),
  todo(5, '2026-12-01'),
];
const ids = (sort: ListSort) => sortTodos(ITEMS, sort).map((t) => t.id);

describe('sortTodos', () => {
  it('leaves the default order alone', () => {
    expect(ids('default')).toEqual([1, 2, 3, 4, 5]);
  });

  it('sorts by due date, undated last both ways and ties as they came', () => {
    expect(ids('due_asc')).toEqual([3, 5, 2, 1, 4]);
    expect(ids('due_desc')).toEqual([2, 3, 5, 1, 4]);
  });

  it('puts starred first, soonest due within each', () => {
    expect(ids('starred')).toEqual([3, 4, 5, 2, 1]);
  });

  it('never reorders the array it was given', () => {
    ids('due_desc');
    expect(ITEMS.map((t) => t.id)).toEqual([1, 2, 3, 4, 5]);
  });
});

it('To Do does not offer Starred first, which it always does', () => {
  expect(sortOptions('next').map((o) => o.value)).toEqual(['default', 'due_asc', 'due_desc']);
  expect(sortOptions('someday').map((o) => o.value)).toContain('starred');
});
