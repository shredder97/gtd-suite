import { sortOptions, type ListSort, type SortableList } from '../listSort';

interface Props {
  list: SortableList;
  value: ListSort;
  onChange: (sort: ListSort) => void;
}

/** A list's sort choice (listSort.ts). One select, not the shared SortControl: that one's
 *  ascending/descending arrow means nothing for "Default order" or "Starred first". */
export function SortSelect({ list, value, onChange }: Props) {
  return (
    <label className="inline-flex shrink-0 items-center gap-2 text-xs text-muted">
      Sort
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ListSort)}
        aria-label="Sort"
        className={`rounded-lg border bg-cream px-2 py-1.5 text-base sm:text-sm focus:border-brand focus:outline-none ${
          value === 'default' ? 'border-line text-charcoal' : 'border-brand text-brand-ink'
        }`}
      >
        {sortOptions(list).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
