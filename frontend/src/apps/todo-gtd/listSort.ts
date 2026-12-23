/**
 * The order a working list shows its to-dos in, chosen per list and kept per device in
 * localStorage, like the triage layout (triageLayout.ts). Sorting happens inside each of a
 * page's sections, so the headings stay. Inbox and Today have no choice: their order is
 * what they are for.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { Todo } from './types';

export type ListSort = 'default' | 'starred' | 'due_asc' | 'due_desc';
export type SortableList = 'next' | 'waiting' | 'someday' | 'project' | 'search';

const OPTIONS: { value: ListSort; label: string }[] = [
  { value: 'default', label: 'Default order' },
  { value: 'starred', label: 'Starred first' },
  { value: 'due_asc', label: 'Due soonest' },
  { value: 'due_desc', label: 'Due latest' },
];

/** What a list offers. To Do always pins its starred to-dos on top, so "Starred first"
 *  there would be "Due soonest" under another name. */
export function sortOptions(list: SortableList) {
  return list === 'next' ? OPTIONS.filter((o) => o.value !== 'starred') : OPTIONS;
}

/** Dates are YYYY-MM-DD, so they compare as text. No date goes last in both directions. */
function byDue(a: Todo, b: Todo, direction: 1 | -1): number {
  if (a.due_date === b.due_date) return 0;
  if (!a.due_date) return 1;
  if (!b.due_date) return -1;
  return a.due_date < b.due_date ? -direction : direction;
}

/** Ties keep the order the server sent. */
export function sortTodos(items: Todo[], sort: ListSort): Todo[] {
  if (sort === 'default') return items;
  return [...items].sort((a, b) => {
    if (sort === 'starred') return Number(b.star) - Number(a.star) || byDue(a, b, 1);
    return byDue(a, b, sort === 'due_asc' ? 1 : -1);
  });
}

export const sortKey = (list: SortableList) => `todo-gtd-sort-${list}`;

// Choices made since the page loaded, so one still applies when storage is blocked.
const chosen = new Map<SortableList, ListSort>();
const listeners = new Set<() => void>();

function readListSort(list: SortableList): ListSort {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(sortKey(list));
  } catch {
    // storage blocked
  }
  return sortOptions(list).find((o) => o.value === stored)?.value ?? 'default';
}

function saveListSort(list: SortableList, sort: ListSort): void {
  try {
    if (sort === 'default') localStorage.removeItem(sortKey(list));
    else localStorage.setItem(sortKey(list), sort);
  } catch {
    // Not remembered, still applied for this page.
  }
  chosen.set(list, sort);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useListSort(list: SortableList): [ListSort, (sort: ListSort) => void] {
  const sort = useSyncExternalStore(subscribe, () => chosen.get(list) ?? readListSort(list));
  const save = useCallback((next: ListSort) => saveListSort(list, next), [list]);
  return [sort, save];
}

/** For tests: forget this page load's choices, leaving what was stored. */
export function resetListSorts(): void {
  chosen.clear();
}
