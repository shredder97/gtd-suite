// @vitest-environment jsdom
//
// The sort choice on each page that has one: it reorders inside the page's sections and
// never across them, each list keeps its own, and it is still there after a reload.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const { listTodosMock } = vi.hoisted(() => ({ listTodosMock: vi.fn() }));
vi.mock('./api', () => ({
  listTodos: listTodosMock,
  updateTodo: vi.fn(),
  createTodo: vi.fn(),
  todayTodos: vi.fn().mockResolvedValue([]),
  listProjects: vi
    .fn()
    .mockResolvedValue([
      { id: 7, name: 'Garden', notes: '', status: 'active', open_count: 1, created_at: '', updated_at: '' },
    ]),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  getFilters: vi.fn().mockResolvedValue({ contexts: [], tags: [], people: [], status_counts: {} }),
}));
vi.mock('./FromProjects', () => ({ FromProjects: () => null }));

import { resetListSorts, sortKey } from './listSort';
import { NextActionsPage } from './NextActionsPage';
import { ProjectDetailPage } from './ProjectDetailPage';
import { SearchPage } from './SearchPage';
import { SomedayPage } from './SomedayPage';
import type { Todo, TodoStatus } from './types';
import { WaitingPage } from './WaitingPage';

let nextId = 1;
const todo = (title: string, status: TodoStatus, due_date: string | null, over: Partial<Todo> = {}): Todo => ({
  id: nextId++,
  title,
  notes: '',
  project_id: null,
  project_name: null,
  context: '',
  tags: [],
  status,
  star: false,
  due_date,
  repeat: '',
  auto_star_on_due: false,
  source: 'ui',
  created_at: '2026-08-06T12:00:00Z',
  updated_at: '2026-08-06T12:00:00Z',
  completed_at: null,
  ...over,
});

let container: HTMLDivElement;
let root: Root;
let todos: Todo[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  resetListSorts();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  listTodosMock
    .mockReset()
    .mockImplementation(({ status }: { status?: string }) =>
      Promise.resolve(todos.filter((t) => !status || t.status === status)),
    );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function open(path: string) {
  await act(async () => {
    root.render(
      <MemoryRouter key={path} initialEntries={[path]}>
        <Routes>
          <Route path="/next" element={<NextActionsPage />} />
          <Route path="/waiting" element={<WaitingPage />} />
          <Route path="/someday" element={<SomedayPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/projects/:id" element={<ProjectDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  await act(async () => {});
}

/** A fresh load of the app: nothing kept but what was stored. */
async function reopen(path: string) {
  act(() => root.unmount());
  resetListSorts();
  root = createRoot(container);
  await open(path);
}

const select = () => container.querySelector<HTMLSelectElement>('select[aria-label="Sort"]');
/** The to-dos' titles, top to bottom. */
const shown = () => {
  const titles = new Set(todos.map((t) => t.title));
  return [...container.querySelectorAll('p')].map((p) => p.textContent ?? '').filter((t) => titles.has(t));
};
function choose(value: string) {
  act(() => {
    select()!.value = value;
    select()!.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it('To Do sorts inside each context, starred still on top', async () => {
  todos = [
    todo('calls none', 'next_action', null, { context: '@calls' }),
    todo('calls late', 'next_action', '2026-12-30', { context: '@calls' }),
    todo('calls soon', 'next_action', '2026-12-02', { context: '@calls' }),
    todo('errand', 'next_action', '2026-12-01', { context: '@errands' }),
    todo('star', 'next_action', null, { context: '@errands', star: true }),
  ];
  await open('/next');
  expect(shown()).toEqual(['star', 'calls none', 'calls late', 'calls soon', 'errand']);
  choose('due_asc');
  expect(shown()).toEqual(['star', 'calls soon', 'calls late', 'calls none', 'errand']);
  choose('due_desc');
  expect(shown()).toEqual(['star', 'calls late', 'calls soon', 'calls none', 'errand']);
});

it('To Do reads a stored choice it does not offer as the default', async () => {
  todos = [todo('b', 'next_action', '2026-12-30'), todo('a', 'next_action', '2026-12-01')];
  localStorage.setItem(sortKey('next'), 'starred');
  await open('/next');
  expect(select()!.value).toBe('default');
  expect(shown()).toEqual(['b', 'a']);
});

it('Waiting sorts each section and shows what it sorted by', async () => {
  todos = [
    todo('w late', 'waiting_for', '2099-12-30'),
    todo('w star', 'waiting_for', null, { star: true }),
    todo('d late', 'delegated', '2099-12-30'),
    todo('d soon', 'delegated', '2099-12-01'),
  ];
  await open('/waiting');
  expect(container.textContent).toContain('Dec 30');
  expect(container.querySelectorAll('[aria-label="Starred"]')).toHaveLength(1);
  choose('starred');
  expect(shown()).toEqual(['w star', 'w late', 'd soon', 'd late']);
});

it('Someday keeps what is back on top, remembers its choice, and leaves the other lists alone', async () => {
  todos = [
    todo('later', 'someday_maybe', '2026-12-30'),
    todo('sooner', 'someday_maybe', '2026-12-01'),
    todo('back', 'someday_maybe', null, { revisit_on: '2026-01-01' }),
    todo('w late', 'waiting_for', '2026-12-30'),
    todo('w soon', 'waiting_for', '2026-12-01'),
  ];
  await open('/someday');
  choose('due_asc');
  expect(shown()).toEqual(['back', 'sooner', 'later']);
  await reopen('/someday');
  expect(select()!.value).toBe('due_asc');
  expect(shown()).toEqual(['back', 'sooner', 'later']);
  await open('/waiting');
  expect(select()!.value).toBe('default');
  expect(shown()).toEqual(['w late', 'w soon']);
});

it('a project sorts its open groups and not its finished one', async () => {
  todos = [
    todo('n late', 'next_action', '2026-12-30'),
    todo('n soon', 'next_action', '2026-12-01'),
    todo('f late', 'done', '2026-12-30'),
    todo('f soon', 'done', '2026-12-01'),
  ];
  await open('/projects/7');
  choose('due_asc');
  expect(shown()).toEqual(['n soon', 'n late', 'f late', 'f soon']);
});

it('a project with nothing open has nothing to sort', async () => {
  todos = [todo('f', 'done', null)];
  await open('/projects/7');
  expect(shown()).toEqual(['f']);
  expect(select()).toBeNull();
});

it('Contexts sorts inside a context, and search results inside each open status', async () => {
  todos = [
    todo('a late', 'next_action', '2026-12-30', { context: '@a' }),
    todo('a soon', 'waiting_for', '2026-12-01', { context: '@a' }),
    todo('b', 'next_action', '2026-11-01', { context: '@b' }),
    todo('f late', 'done', '2026-12-30'),
    todo('f soon', 'done', '2026-12-01'),
  ];
  await open('/search');
  choose('due_asc');
  expect(shown()).toEqual(['a soon', 'a late', 'b']);
  await open('/search?q=x');
  expect(shown()).toEqual(['b', 'a late', 'a soon', 'f late', 'f soon']);
});

it('a choice still applies when storage is blocked', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  todos = [todo('late', 'someday_maybe', '2026-12-30'), todo('soon', 'someday_maybe', '2026-12-01')];
  await open('/someday');
  choose('due_asc');
  expect(shown()).toEqual(['soon', 'late']);
});
