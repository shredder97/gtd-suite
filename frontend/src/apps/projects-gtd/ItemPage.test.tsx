// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { SearchPage } from './EverythingPage';
import { ItemPage } from './ItemPage';

const api = vi.hoisted(() => ({
  listBoards: vi.fn().mockResolvedValue([]),
  search: vi.fn(),
  getMuted: vi.fn().mockResolvedValue(false),
  getProject: vi.fn().mockResolvedValue({ dock: [] }),
  getItem: vi.fn(),
  updateItem: vi.fn().mockResolvedValue({}),
}));
vi.mock('./api', () => api);
vi.mock('./ProjectsShell', () => ({
  ProjectsShell: ({ children }: { children: ReactNode }) => children,
  usePeople: () => ({ people: [] }),
}));

function CardLocation() {
  const location = useLocation();
  return location.pathname + location.search;
}

it('opens an archived checklist from its step, with read-only children and only Restore', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const list = { id: 20, type: 'checklist', board_id: 1, board_name: 'Kitchen', card_id: 2, title: 'Prep' };
  const step = { id: 21, type: 'step', parent_id: 20, card_id: 2, title: 'Sand', completed: true };
  api.getItem
    .mockResolvedValueOnce({ recording: step })
    .mockResolvedValueOnce({ recording: { ...list, status: 'archived' }, ancestors: [], children: [step] })
    .mockResolvedValueOnce({ recording: { ...list, status: 'active' } });
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/i/21']}>
          <Routes>
            <Route path="/i/:id" element={<ItemPage />} />
            <Route path="/p/:id/cards" element={<CardLocation />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    expect(api.getItem).toHaveBeenLastCalledWith(20);
    expect(host.querySelector('li')?.textContent).toBe('Sand');
    expect(host.querySelector('input, textarea')).toBeNull();
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Restore it']);
    await act(async () => host.querySelector('button')!.click());
    expect(api.updateItem).toHaveBeenCalledWith(20, { status: 'active' });
    expect(host.textContent).toBe('/p/1/cards?card=2');
  } finally {
    act(() => root.unmount());
  }
});

it('links search results to the checklist for grouped steps and the card for flat steps', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const step = { type: 'step', board_id: 1, card_id: 2, created_at: '2026-11-01T00:00:00Z' };
  api.search.mockResolvedValueOnce({
    count: 2,
    results: [
      { ...step, id: 21, parent_id: 20, title: 'Sand' },
      { ...step, id: 22, parent_id: null, title: 'Sand again' },
    ],
  });
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/search?q=Sand']}>
          <SearchPage />
        </MemoryRouter>,
      );
    });
    expect([...host.querySelectorAll('li a')].map((a) => a.getAttribute('href'))).toEqual([
      '/i/20',
      '/p/1/cards?card=2',
    ]);
  } finally {
    act(() => root.unmount());
  }
});
