// @vitest-environment jsdom
//
// The card sheet's write queue: a tap that lands while a notes save is out runs after
// it; a failed save drops what is queued behind it; and a queued move that comes back
// with an AI's edit shows that edit, so the next blur does not overwrite it.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../core/api/client';
import type { Board, Card, Item } from './types';

const api = vi.hoisted(() => ({
  updateCard: vi.fn(),
  moveCard: vi.fn(),
  // The card's comments and boosts (CardThread): an empty discussion.
  cardThread: vi.fn(
    async (): Promise<{
      comments: Item[];
      subtasks: Partial<Item>[];
      checklists: Partial<Item>[];
      boosts: [];
    }> => ({ comments: [], subtasks: [], checklists: [], boosts: [] }),
  ),
  boostCard: vi.fn(),
  boostItem: vi.fn(),
  commentOnCard: vi.fn(),
  removeBoost: vi.fn(),
  completeItem: vi.fn(),
  createItem: vi.fn(),
  createCard: vi.fn(),
  updateItem: vi.fn(),
}));
vi.mock('./api', () => api);

import { CardSheet } from './CardSheet';

const CARD: Card = {
  id: 1,
  board_id: 1,
  board_name: 'B',
  column_id: 1,
  column_name: 'To do',
  title: 'T',
  notes: 'A',
  due_date: null,
  position: 0,
  status: 'active',
  source: 'ui',
  source_client: null,
  version: 1,
  created_at: '2026-10-12T00:00:00Z',
  updated_at: '2026-10-12T00:00:00Z',
};
const BOARD: Board = {
  id: 1,
  name: 'B',
  notes: '',
  status: 'active',
  updated_at: '',
  archived_cards: 0,
  columns: [
    { id: 1, board_id: 1, name: 'To do', position: 0, done: false, cards: [CARD] },
    { id: 2, board_id: 1, name: 'Done', position: 1, done: true, cards: [] },
  ],
};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let onClose: ReturnType<typeof vi.fn<() => void>>;

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  api.updateCard.mockReset();
  api.moveCard.mockReset();
  onClose = vi.fn<() => void>();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<CardSheet card={CARD} board={BOARD} onClose={onClose} reload={async () => null} />);
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const notes = () => host.querySelector('textarea')!;
const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === name)!;

/** Type into the notes and leave them: the blur queues the save. */
async function editNotes(text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(notes(), text);
    notes().dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    notes().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}

describe('CardSheet write queue', () => {
  it('runs a Move tapped while a notes save is out, after the save', async () => {
    let finish!: (c: Card) => void;
    api.updateCard.mockReturnValueOnce(
      new Promise<Card>((r) => {
        finish = r;
      }),
    );
    api.moveCard.mockResolvedValueOnce({ ...CARD, notes: 'B', version: 3, column_id: 2, column_name: 'Done' });
    await editNotes('B');
    expect(button('Done').disabled).toBe(false);
    await act(async () => {
      button('Done').click();
    });
    expect(api.moveCard).not.toHaveBeenCalled();
    await act(async () => {
      finish({ ...CARD, notes: 'B', version: 2 });
    });
    expect(api.updateCard).toHaveBeenCalledWith(1, { notes: 'B', version: 1 });
    expect(api.moveCard).toHaveBeenCalledWith(1, 2, undefined);
  });

  it('drops an Archive queued behind a failed save, and keeps the sheet open', async () => {
    let fail!: (e: Error) => void;
    api.updateCard.mockReturnValueOnce(
      new Promise<Card>((_, reject) => {
        fail = reject;
      }),
    );
    await editNotes('B');
    await act(async () => {
      button('Archive card').click();
    });
    await act(async () => {
      fail(new ApiError(422, null, 'Notes are too long.'));
    });
    expect(api.updateCard).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(notes().value).toBe('B');
  });

  it('shows an AI edit a queued move returns, so the next blur saves nothing', async () => {
    let finish!: (c: Card) => void;
    api.updateCard.mockReturnValueOnce(
      new Promise<Card>((r) => {
        finish = r;
      }),
    );
    api.moveCard.mockResolvedValueOnce({ ...CARD, notes: 'C from the AI', version: 3, column_id: 2 });
    await editNotes('B');
    await act(async () => {
      button('Done').click();
    });
    await act(async () => {
      finish({ ...CARD, notes: 'B', version: 2 });
    });
    expect(notes().value).toBe('C from the AI');
    await act(async () => {
      notes().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(api.updateCard).toHaveBeenCalledTimes(1);
  });
});

describe('CardSheet subtasks', () => {
  it('makes a subtask a card just below, with its people and date, and archives the subtask', async () => {
    const step = {
      id: 5,
      type: 'step' as const,
      title: 'Order grout',
      completed: false,
      due_on: '2026-11-02',
      assignees: [{ id: 2, name: 'Claude', kind: 'ai' as const, color: '' }],
    };
    api.cardThread.mockResolvedValue({ comments: [], subtasks: [step], checklists: [], boosts: [] });
    api.createCard.mockResolvedValue({ ...CARD, id: 9 });
    api.updateCard.mockResolvedValue({ ...CARD, id: 9 });
    api.updateItem.mockResolvedValue({});
    const second = { ...CARD, id: 2, title: 'U' };
    const board = { ...BOARD, columns: [{ ...BOARD.columns[0], cards: [CARD, second] }, BOARD.columns[1]] };
    act(() => root.unmount()); // the sheet keeps the card it opened with: open this one fresh
    root = createRoot(host);
    await act(async () => {
      root.render(<CardSheet card={second} board={board} onClose={onClose} reload={async () => null} />);
    });
    expect(host.querySelector('[aria-label="0 of 1 subtasks done"]')).not.toBeNull();
    const make = host.querySelector<HTMLButtonElement>('button[aria-label=\'Make "Order grout" a card\']')!;
    await act(async () => {
      make.click();
    });
    expect(api.createCard).toHaveBeenCalledWith(1, 1, 'Order grout', 2); // below card 2, the second
    expect(api.updateCard).toHaveBeenCalledWith(9, { due_date: '2026-11-02', assignee_ids: [2] });
    expect(api.updateItem).toHaveBeenCalledWith(5, { status: 'archived' });
  });

  it("keeps a held card's new card On Hold, and offers nothing on an archived card", async () => {
    const step = { id: 6, type: 'step' as const, title: 'Seal', completed: false, due_on: null, assignees: [] };
    api.cardThread.mockResolvedValue({ comments: [], subtasks: [step], checklists: [], boosts: [] });
    api.createCard.mockResolvedValue({ ...CARD, id: 10 });
    api.updateCard.mockReset().mockResolvedValue({ ...CARD, id: 10 });
    const open = async (card: Card) => {
      act(() => root.unmount());
      root = createRoot(host);
      await act(async () => {
        root.render(<CardSheet card={card} board={BOARD} onClose={onClose} reload={async () => null} />);
      });
    };
    await open({ ...CARD, id: 3, on_hold: true });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label=\'Make "Seal" a card\']')!.click();
    });
    expect(api.updateCard).toHaveBeenCalledWith(10, { on_hold: true });
    await open({ ...CARD, id: 4, status: 'archived' });
    expect(host.querySelector('button[aria-label=\'Make "Seal" a card\']')).toBeNull();
  });
});

describe('CardSheet named checklists', () => {
  const openThread = async (reload: () => Promise<null> = async () => null) => {
    api.cardThread.mockResolvedValue({
      comments: [],
      boosts: [],
      checklists: [{ id: 20, title: 'Preparation', version: 3 }],
      subtasks: [
        { id: 21, title: 'Sand', parent_id: 20, completed: true },
        { id: 22, title: 'Prime', parent_id: 20, completed: false },
        { id: 23, title: 'Flat task', parent_id: null, completed: false },
      ],
    });
    api.createItem.mockReset().mockResolvedValue({});
    api.updateItem.mockReset().mockResolvedValue({});
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(<CardSheet card={CARD} board={BOARD} onClose={onClose} reload={reload} />);
    });
  };
  const type = async (input: HTMLInputElement, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const submit = async (input: HTMLInputElement) => {
    await act(async () => {
      input.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  };

  it('groups named and flat steps with separate progress, and hides checked steps across lists', async () => {
    await openThread();
    const named = host.querySelector('section[aria-label="Preparation"]')!;
    const flat = host.querySelector('section[aria-label="Subtasks"]')!;
    expect(named.textContent).toContain('Preparation');
    expect(named.querySelector('[aria-label="1 of 2 subtasks done"]')).not.toBeNull();
    expect(named.textContent).toContain('Sand');
    expect(named.textContent).not.toContain('Flat task');
    expect(flat.querySelector('[aria-label="0 of 1 subtasks done"]')).not.toBeNull();
    expect(flat.textContent).toContain('Flat task');
    await act(async () => button('Hide checked items').click());
    expect(named.querySelector('[aria-label="Subtask Sand"]')).toBeNull();
    expect(named.querySelector('[aria-label="Subtask Prime"]')).not.toBeNull();
    await act(async () => button('Show checked items (1)').click());
  });

  it('creates a checklist on the card, and adds steps to its parent', async () => {
    const reload = vi.fn(async () => null);
    await openThread(reload);
    await act(async () => button('Add checklist').click());
    const name = host.querySelector<HTMLInputElement>('[aria-label="New checklist name"]')!;
    expect(name.value).toBe('Checklist');
    await type(name, 'Finish');
    await submit(name);
    expect(api.createItem).toHaveBeenCalledWith(1, 'checklist', { title: 'Finish' }, { card_id: 1 });
    const input = host.querySelector<HTMLInputElement>(
      'section[aria-label="Preparation"] [aria-label="New subtask in Preparation"]',
    )!;
    await type(input, 'Wash');
    await submit(input);
    expect(api.createItem).toHaveBeenCalledWith(1, 'step', { title: 'Wash' }, { parent_id: 20 });
    expect(reload).toHaveBeenCalledTimes(1);
    const flat = host.querySelector<HTMLInputElement>('section[aria-label="Subtasks"] [aria-label="New subtask"]')!;
    await type(flat, 'Flat addition');
    await submit(flat);
    expect(api.createItem).toHaveBeenCalledWith(1, 'step', { title: 'Flat addition' }, { card_id: 1 });
    expect(reload).toHaveBeenCalledTimes(2);
    api.completeItem.mockResolvedValueOnce({});
    await act(async () => host.querySelector<HTMLInputElement>('[aria-label="Subtask Prime"]')!.click());
    expect(api.completeItem).toHaveBeenCalledWith(22, true);
    expect(reload).toHaveBeenCalledTimes(3);
  });

  it('refreshes the badge when only part of a paste succeeds', async () => {
    const reload = vi.fn(async () => null);
    await openThread(reload);
    api.createItem.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Failed'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => 'Wash\nDry' } });
    await act(async () => {
      host.querySelector('[aria-label="New subtask in Preparation"]')!.dispatchEvent(paste);
    });
    confirm.mockRestore();
    expect(api.createItem).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('renames inline and archives only after confirmation', async () => {
    await openThread();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Rename Preparation"]')!.click());
    const name = host.querySelector<HTMLInputElement>('[aria-label="Checklist name"]')!;
    await type(name, 'Ready');
    await submit(name);
    expect(api.updateItem).toHaveBeenCalledWith(20, { title: 'Ready', version: 3 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await act(async () => button('Archive').click());
    expect(api.updateItem).not.toHaveBeenCalledWith(20, { status: 'archived', version: 3 });
    confirm.mockReturnValue(true);
    await act(async () => button('Archive').click());
    expect(api.updateItem).toHaveBeenCalledWith(20, { status: 'archived', version: 3 });
    confirm.mockRestore();
  });

  it('shows failed checklist writes in the alert', async () => {
    await openThread();
    api.createItem.mockRejectedValueOnce(new Error('Failed'));
    await act(async () => button('Add checklist').click());
    await submit(host.querySelector<HTMLInputElement>('[aria-label="New checklist name"]')!);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('keeps the rename open when saving fails, and reloads the board after an archive', async () => {
    const reload = vi.fn(async () => null);
    await openThread(reload);
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Rename Preparation"]')!.click());
    api.updateItem.mockRejectedValueOnce(new Error('Failed'));
    const name = host.querySelector<HTMLInputElement>('[aria-label="Checklist name"]')!;
    await type(name, 'Ready');
    await submit(name);
    expect(host.querySelector<HTMLInputElement>('[aria-label="Checklist name"]')?.value).toBe('Ready');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    reload.mockClear();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await act(async () => button('Archive').click());
    expect(api.updateItem).toHaveBeenCalledWith(20, { status: 'archived', version: 3 });
    expect(reload).toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('refuses a stale rename, shows the latest and says so', async () => {
    await openThread();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Rename Preparation"]')!.click());
    api.cardThread.mockClear();
    api.updateItem.mockRejectedValueOnce(new ApiError(409, null, 'This changed since it was opened.'));
    const name = host.querySelector<HTMLInputElement>('[aria-label="Checklist name"]')!;
    await type(name, 'Ready');
    await submit(name);
    expect(api.updateItem).toHaveBeenCalledWith(20, { title: 'Ready', version: 3 });
    expect(api.cardThread).toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('This checklist changed somewhere else');
    // The stale draft closes, so the latest name shows and a retry starts from it.
    expect(host.querySelector('[aria-label="Checklist name"]')).toBeNull();
  });

  it('a rename keeps the version it was opened at through a refresh', async () => {
    await openThread();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Rename Preparation"]')!.click());
    // An agent renames it meanwhile; ticking a subtask refreshes the thread at version 4.
    api.cardThread.mockResolvedValue({
      comments: [],
      boosts: [],
      checklists: [{ id: 20, title: 'Prep (AI)', version: 4 }],
      subtasks: [{ id: 22, title: 'Prime', parent_id: 20, completed: false }],
    });
    api.completeItem.mockResolvedValueOnce({});
    await act(async () => host.querySelector<HTMLInputElement>('[aria-label="Subtask Prime"]')!.click());
    const name = host.querySelector<HTMLInputElement>('[aria-label="Checklist name"]')!;
    await type(name, 'Ready');
    await submit(name);
    expect(api.updateItem).toHaveBeenCalledWith(20, { title: 'Ready', version: 3 });
  });

  it('offers no new checklist or subtask on an archived card', async () => {
    await openThread();
    act(() => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(
        <CardSheet card={{ ...CARD, status: 'archived' }} board={BOARD} onClose={onClose} reload={async () => null} />,
      );
    });
    expect(host.querySelector('section[aria-label="Preparation"]')).not.toBeNull();
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Add checklist')).toBe(false);
    expect(host.querySelector('[aria-label="New subtask"]')).toBeNull();
    expect(host.querySelector('[aria-label="New subtask in Preparation"]')).toBeNull();
  });
});
