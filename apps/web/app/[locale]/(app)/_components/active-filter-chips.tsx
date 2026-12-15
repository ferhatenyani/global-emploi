'use client';
/**
 * Removable chips reflecting every active filter, displayed above the job feed.
 * Each chip's X removes that one facet; the trailing "Tout effacer" wipes
 * everything back to defaults.
 */
import { useTranslations } from 'next-intl';
import { Chip, cn } from '@jobmarket/ui';
import { contractLabel, remoteLabel } from '../_lib/format';
import {
  DEFAULT_FILTERS,
  SALARY_MAX,
  SALARY_MIN,
  countActiveFilters,
  type FiltersState,
} from './filter-panel';

export interface ActiveFilterChipsProps {
  filters: FiltersState;
  onChange: (next: FiltersState) => void;
  className?: string;
}

function formatSalaryShort(n: number): string {
  if (n >= 1000) return `${Math.round(n / 1000)}k€`;
  return `${n}€`;
}

export function ActiveFilterChips({ filters, onChange, className }: ActiveFilterChipsProps) {
  const t = useTranslations('jobs');
  const tFilters = useTranslations('jobs.filters');
  const tContract = useTranslations('jobs.filters.contract');
  const tRemote = useTranslations('jobs.filters.remote');
  const tSource = useTranslations('jobs.filters.source');
  const tLang = useTranslations('jobs.filters.language');
  const tPostedShort = useTranslations('jobs.filters.chips.postedShort');
  const tCity = useTranslations('account.profileFields.cities');
  const tCountry = useTranslations('account.profileFields.countries');
  const count = countActiveFilters(filters);
  if (count === 0) return null;

  const chips: { key: string; label: string; remove: () => void }[] = [];

  if (filters.query.trim()) {
    chips.push({
      key: `q-${filters.query}`,
      label: tFilters('chips.queryLabel', { query: filters.query.trim() }),
      remove: () => onChange({ ...filters, query: '' }),
    });
  }
  if (filters.country) {
    const code = filters.country;
    chips.push({
      key: `country-${code}`,
      label: tCountry(code),
      remove: () => onChange({ ...filters, country: null }),
    });
  }
  for (const loc of filters.locations) {
    chips.push({
      key: `loc-${loc}`,
      label: tCity(loc),
      remove: () => onChange({ ...filters, locations: filters.locations.filter((v) => v !== loc) }),
    });
  }
  for (const c of filters.contractTypes) {
    const key = contractLabel(c);
    chips.push({
      key: `ct-${c}`,
      label: key ? tContract(key) : c,
      remove: () =>
        onChange({
          ...filters,
          contractTypes: filters.contractTypes.filter((v) => v !== c),
        }),
    });
  }
  if (filters.remote !== 'all') {
    const rk = remoteLabel(filters.remote);
    if (rk) {
      chips.push({
        key: `remote-${filters.remote}`,
        label: tRemote(rk),
        remove: () => onChange({ ...filters, remote: 'all' }),
      });
    }
  }
  if (filters.salary[0] > SALARY_MIN || filters.salary[1] < SALARY_MAX) {
    const min = formatSalaryShort(filters.salary[0]);
    const max =
      filters.salary[1] >= SALARY_MAX ? tFilters('salary.maxPlus') : formatSalaryShort(filters.salary[1]);
    chips.push({
      key: 'salary',
      label: `${min} – ${max}`,
      remove: () => onChange({ ...filters, salary: [SALARY_MIN, SALARY_MAX] }),
    });
  }
  for (const s of filters.sources) {
    chips.push({
      key: `src-${s}`,
      label: tSource(s),
      remove: () =>
        onChange({ ...filters, sources: filters.sources.filter((v) => v !== s) }),
    });
  }
  for (const l of filters.languages) {
    chips.push({
      key: `lang-${l}`,
      label: tLang(l),
      remove: () =>
        onChange({ ...filters, languages: filters.languages.filter((v) => v !== l) }),
    });
  }
  if (filters.postedWithin !== 'all') {
    const shortKey = String(filters.postedWithin) as '1' | '7' | '30';
    chips.push({
      key: 'posted',
      label: tFilters('chips.postedPrefix', { value: tPostedShort(shortKey) }),
      remove: () => onChange({ ...filters, postedWithin: 'all' }),
    });
  }

  return (
    <div className={cn('flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible', className)}>
      {chips.map((chip) => (
        <Chip
          key={chip.key}
          size="sm"
          removable
          onRemove={chip.remove}
          className="shrink-0"
        >
          {chip.label}
        </Chip>
      ))}
      {count >= 2 ? (
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_FILTERS })}
          className="ms-1 shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-500/10 dark:text-primary-400"
        >
          {t('list.clearAll')}
        </button>
      ) : null}
    </div>
  );
}
