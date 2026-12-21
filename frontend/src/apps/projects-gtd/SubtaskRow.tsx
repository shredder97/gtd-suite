import { useRef, useState, type ReactNode } from 'react';
import { ConflictNote } from '../../shared/autosave/ConflictNote';
import { SaveStatus } from '../../shared/autosave/SaveStatus';
import { useDraft } from '../../shared/autosave/useDraft';
import { getItem, updateItem } from './api';
import { usePeople } from './ProjectsShell';
import type { Item, Person } from './types';
import { day } from './ui';

interface RowProps {
  step: Item;
  readOnly: boolean;
  onToggle: () => void;
  /** Called once, when the form closes, if anything was written. */
  onChanged: (archived: boolean) => void;
  /** Which drafts a check-off on the card or to-do saves first (`flushDrafts`). */
  group: string;
  extra?: ReactNode;
}

export function SubtaskRow({ step, readOnly, onToggle, onChanged, group, extra }: RowProps) {
  // The step as it was when the form opened: its version is the one each save names first.
  const [opened, setOpened] = useState<Item | null>(null);
  if (opened && !readOnly)
    return (
      <li>
        <SubtaskForm step={opened} group={group} close={() => setOpened(null)} onChanged={onChanged} />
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

interface StepForm {
  title: string;
  due_on: string;
  assignee_ids: (number | 'me')[];
}

/** A subtask's edits save as they are made: the title after a pause, the date on leaving it,
 *  people at once. Close ends it; a refused or clashing save keeps it open. */
function SubtaskForm({
  step,
  group,
  close,
  onChanged,
}: Pick<RowProps, 'step' | 'onChanged' | 'group'> & { close: () => void }) {
  const { people } = usePeople();
  const wrote = useRef(false);
  // Archived people can still appear on a step. Allow removal, but don't resubmit
  // them: only active people can be assigned by the API. Each assignee says its own status.
  // The people as opened send nothing, so taking off only an archived one still sends [];
  // once a box is ticked or unticked they always send, so putting them back is saved too.
  const picked = useRef(false);
  const archived = new Set(step.assignees.filter((p) => p.status === 'archived').map(personId));
  const original = step.assignees.map(personId);
  const d = useDraft<Item, StepForm>(`step:${step.id}`, {
    record: step,
    open: (r) => ({ title: r.title, due_on: r.due_on ?? '', assignee_ids: r.assignees.map(personId) }),
    payload: (f) => ({
      title: f.title.trim() || undefined,
      due_on: f.due_on || null,
      assignee_ids:
        !picked.current && JSON.stringify(f.assignee_ids) === JSON.stringify(original)
          ? undefined
          : f.assignee_ids.filter((id) => !archived.has(id)),
    }),
    write: (fields, latest) => updateItem(latest.id, { ...fields, version: latest.version }),
    reload: async (latest) => (await getItem(latest.id)).recording,
    text: () => ['title'],
    // The server names each person by id (and drops an archived one): show what it kept.
    settle: (_, sent) => ('assignee_ids' in sent ? ['assignee_ids'] : []),
    group,
    onSaved: () => {
      wrote.current = true;
    },
  });
  const choices: { id: number | 'me'; name: string }[] = people.map((p) => ({ id: personId(p), name: p.name }));
  if (!choices.some((c) => c.id === 'me') && !original.includes('me')) choices.push({ id: 'me', name: 'Me' });
  for (const p of step.assignees) {
    if (!choices.some((c) => c.id === personId(p))) choices.push({ id: personId(p), name: p.name });
  }
  const ids = d.draft.assignee_ids;

  const done = (archivedNow: boolean) => {
    close();
    if (wrote.current || archivedNow) onChanged(archivedNow);
  };
  const finish = async () => {
    if (await d.close()) done(false);
  };
  const archive = async () => {
    if (!(await d.close())) return;
    if (await d.run((latest) => updateItem(latest.id, { status: 'archived', version: latest.version }))) done(true);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void finish();
      }}
    >
      <div className="space-y-2 rounded-lg bg-bc-wash p-2 text-sm">
        <input
          autoFocus
          aria-label="Subtask title"
          className="bc-input"
          maxLength={500}
          value={d.draft.title}
          onChange={(e) => d.edit({ title: e.target.value })}
          onBlur={(e) => d.leave(e, 'title')}
        />
        <div className="flex flex-wrap gap-2">
          {choices.map(({ id, name }) => (
            <label key={id} className="flex items-center gap-1">
              <input
                type="checkbox"
                className="bc-checkbox"
                checked={ids.includes(id)}
                onChange={(e) => {
                  picked.current = true;
                  d.edit({ assignee_ids: e.target.checked ? [...ids, id] : ids.filter((i) => i !== id) });
                  void d.save('assignee_ids');
                }}
              />
              {name}
            </label>
          ))}
        </div>
        <label className="flex items-center gap-2">
          Due date
          {/* Saved on leaving: a date input reports a whole date after each digit of the year. */}
          <input
            type="date"
            aria-label="Due date"
            className="bc-input w-auto"
            value={d.draft.due_on}
            onChange={(e) => d.edit({ due_on: e.target.value })}
            onBlur={(e) => d.leave(e, 'due_on')}
          />
        </label>
        {d.conflict && <ConflictNote onUseTheirs={d.useTheirs} onKeepMine={d.keepMine} />}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="bc-btn bc-btn-sm bc-btn-primary">
            Close
          </button>
          <SaveStatus
            status={d.status}
            errorMessage={d.error}
            onRetry={d.retry ? () => void d.save() : undefined}
            onDiscard={() => {
              d.discard();
              done(false);
            }}
          />
          <button type="button" className="bc-btn bc-btn-sm ml-auto" onClick={() => void archive()}>
            Archive
          </button>
        </div>
      </div>
    </form>
  );
}
