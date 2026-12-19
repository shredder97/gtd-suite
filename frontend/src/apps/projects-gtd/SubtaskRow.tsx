import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, apiErrorMessage } from '../../core/api/client';
import { updateItem } from './api';
import { usePeople } from './ProjectsShell';
import type { Item, Person } from './types';
import { day } from './ui';

export const SUBTASK_CHANGED =
  'This subtask changed somewhere else (your AI, or another device). Showing the latest; make your change again.';

interface RowProps {
  step: Item;
  readOnly: boolean;
  onToggle: () => void;
  onChanged: (archived: boolean) => void;
  onConflict: () => void;
  extra?: ReactNode;
}

export function SubtaskRow({ step, readOnly, onToggle, onChanged, onConflict, extra }: RowProps) {
  // Keep the version and original assignments together across thread refreshes.
  const [opened, setOpened] = useState<Item | null>(null);
  if (opened && !readOnly)
    return (
      <li>
        <SubtaskForm step={opened} close={() => setOpened(null)} onChanged={onChanged} onConflict={onConflict} />
      </li>
    );
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="bc-checkbox"
        checked={step.completed}
        aria-label={`Subtask ${step.title}`}
        onChange={onToggle}
      />
      <div className="min-w-0 flex-1 break-words">
        <span className={step.completed ? 'text-bc-subtle line-through' : ''}>{step.title}</span>
        {step.assignees.length > 0 && (
          <span className="text-[13px] text-bc-subtle"> {step.assignees.map((a) => a.name).join(', ')}</span>
        )}
        {step.due_on && <span className="text-[13px] text-bc-subtle"> · {day(step.due_on)}</span>}
      </div>
      {!readOnly && (
        <button
          type="button"
          className="py-1 text-xs text-bc-blue underline"
          aria-label={`Edit "${step.title}"`}
          onClick={() => setOpened(step)}
        >
          Edit
        </button>
      )}
      {extra}
    </li>
  );
}

const personId = (person: Person) => (person.kind === 'me' ? 'me' : person.id);

function SubtaskForm({
  step,
  close,
  onChanged,
  onConflict,
}: Pick<RowProps, 'step' | 'onChanged' | 'onConflict'> & { close: () => void }) {
  const { people, reload } = usePeople();
  // Fresh active people, so someone added elsewhere is not taken for archived.
  useEffect(reload, [reload]);
  const [title, setTitle] = useState(step.title);
  const [due, setDue] = useState(step.due_on ?? '');
  const original = step.assignees.map(personId);
  const [ids, setIds] = useState(original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const choices: { id: number | 'me'; name: string }[] = people.map((p) => ({ id: personId(p), name: p.name }));
  if (!choices.some((c) => c.id === 'me') && !original.includes('me')) choices.push({ id: 'me', name: 'Me' });
  // Archived people can still appear on a step. Allow removal, but don't resubmit
  // them: only active people can be assigned by the API. Without a loaded list,
  // send everything and let the server say no rather than drop someone silently.
  const archived = (id: number | 'me') =>
    people.length > 0 && id !== 'me' && original.includes(id) && !people.some((p) => personId(p) === id);
  for (const p of step.assignees) {
    if (!choices.some((c) => c.id === personId(p))) choices.push({ id: personId(p), name: p.name });
  }

  const save = async (archive: boolean) => {
    if (busy || (!archive && !title.trim())) return;
    setBusy(true);
    const changed = ids.length !== original.length || ids.some((id) => !original.includes(id));
    try {
      await updateItem(
        step.id,
        archive
          ? { status: 'archived', version: step.version }
          : {
              title: title.trim(),
              due_on: due || null,
              version: step.version,
              ...(changed && { assignee_ids: ids.filter((id) => !archived(id)) }),
            },
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        close();
        onConflict();
      } else {
        setError(apiErrorMessage(e, 'That did not work.'));
        setBusy(false);
      }
      return;
    }
    close();
    onChanged(archive);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(false);
      }}
    >
      <fieldset disabled={busy} className="space-y-2 rounded-lg bg-bc-wash p-2 text-sm">
        <input
          autoFocus
          aria-label="Subtask title"
          className="bc-input"
          maxLength={500}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {choices.map(({ id, name }) => (
            <label key={id} className="flex items-center gap-1">
              <input
                type="checkbox"
                className="bc-checkbox"
                checked={ids.includes(id)}
                onChange={(e) => setIds(e.target.checked ? [...ids, id] : ids.filter((i) => i !== id))}
              />
              {name}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2">
          Due date
          <input
            type="date"
            aria-label="Due date"
            className="bc-input w-auto"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-bc-unread">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="bc-btn bc-btn-sm bc-btn-primary" disabled={!title.trim()}>
            Save
          </button>
          <button type="button" className="bc-btn bc-btn-sm" onClick={close}>
            Cancel
          </button>
          <button type="button" className="bc-btn bc-btn-sm ml-auto" onClick={() => void save(true)}>
            Archive
          </button>
        </div>
      </fieldset>
    </form>
  );
}
