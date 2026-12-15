'use client';
/**
 * The shared filter UI used by:
 *  - desktop /jobs sidebar (sticky)
 *  - mobile  /jobs drawer
 *
 * It is purely controlled — callers own the state and decide when to commit.
 * `onApply` is fired when the user explicitly applies (used by the drawer);
 * desktop just relies on `onChange` for live updates.
 */
import { type ReactNode, useId } from 'react';
import {
  Briefcase,
  Building2,
  CalendarRange,
  Filter as FilterIcon,
  Globe2,
  Laptop,
  MapPin,
  Wallet,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  Checkbox,
  Chip,
  Radio,
  RadioGroup,
  RangeSlider,
  SearchInput,
  cn,
} from '@jobmarket/ui';
import type {
  ContractType,
  Language,
  RemoteType,
  SourceName,
} from '@jobmarket/types';
import { CITY_OPTIONS } from '../_lib/profile-constants';
import { CONTRACT_OPTIONS, SOURCE_OPTIONS } from '../_lib/format';

export type RemoteFilterValue = 'all' | RemoteType;
export type PostedWithinValue = 'all' | 1 | 7 | 30;

export interface FiltersState {
  query: string;
  /**
   * ISO 3166-1 alpha-2 country code, or null for "all countries". Driven by
   * the top-of-page selector on /jobs, seeded from `user.profile.country` on
   * first paint. Separate from `locations` (city chips) — this is the
   * candidate-country dimension, not a job-location free-text search.
   */
  country: string | null;
  locations: string[];
  contractTypes: ContractType[];
  remote: RemoteFilterValue;
  salary: [number, number];
  sources: SourceName[];
  languages: Language[];
  postedWithin: PostedWithinValue;
}

export const SALARY_MIN = 20000;
export const SALARY_MAX = 200000;

export const DEFAULT_FILTERS: FiltersState = {
  query: '',
  country: null,
  locations: [],
  contractTypes: [],
  remote: 'all',
  salary: [SALARY_MIN, SALARY_MAX],
  sources: [],
  languages: [],
  postedWithin: 'all',
};

export function countActiveFilters(f: FiltersState): number {
  let n = 0;
  if (f.query.trim()) n += 1;
  if (f.country) n += 1;
  if (f.locations.length) n += 1;
  if (f.contractTypes.length) n += 1;
  if (f.remote !== 'all') n += 1;
  if (f.salary[0] > SALARY_MIN || f.salary[1] < SALARY_MAX) n += 1;
  if (f.sources.length) n += 1;
  if (f.languages.length) n += 1;
  if (f.postedWithin !== 'all') n += 1;
  return n;
}

const LANGUAGE_VALUES: ReadonlyArray<Language> = ['fr', 'en'];

function toggle<T>(arr: T[], value: T): T[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

function formatSalaryShort(n: number): string {
  if (n >= 1000) return `${Math.round(n / 1000)}k€`;
  return `${n}€`;
}

interface SectionProps {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}

function Section({ title, icon, children, className }: SectionProps) {
  return (
    <section className={cn('space-y-3', className)}>
      <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
        <span className="inline-flex h-4 w-4 items-center justify-center text-text-secondary [&_svg]:h-3.5 [&_svg]:w-3.5">
          {icon}
        </span>
        {title}
      </h3>
      <div>{children}</div>
    </section>
  );
}

export interface FilterPanelProps {
  value: FiltersState;
  onChange: (next: FiltersState) => void;
  /** Hide the search section when the page header already has a search bar. */
  hideSearch?: boolean;
  className?: string;
}

export function FilterPanel({ value, onChange, hideSearch, className }: FilterPanelProps) {
  const salaryId = useId();
  const t = useTranslations('jobs.filters');
  const tSource = useTranslations('jobs.filters.source');
  const tContract = useTranslations('jobs.filters.contract');
  const tRemote = useTranslations('jobs.filters.remote');
  const tLanguage = useTranslations('jobs.filters.language');
  const tPosted = useTranslations('jobs.filters.postedWithin');
  const tCity = useTranslations('account.profileFields.cities');

  const update = <K extends keyof FiltersState>(key: K, v: FiltersState[K]) => {
    onChange({ ...value, [key]: v });
  };

  return (
    <div className={cn('space-y-7', className)}>
      {!hideSearch ? (
        <Section title={t('headings.search')} icon={<FilterIcon />}>
          <SearchInput
            value={value.query}
            onChange={(e) => update('query', e.target.value)}
            onClear={() => update('query', '')}
            placeholder={t('search.placeholder')}
            size="sm"
            aria-label={t('search.ariaLabel')}
          />
        </Section>
      ) : null}

      <Section title={t('headings.location')} icon={<MapPin />}>
        <div className="flex flex-wrap gap-1.5">
          {CITY_OPTIONS.filter((c) => c !== 'Autre').map((city) => {
            const selected = value.locations.includes(city);
            return (
              <Chip
                key={city}
                size="sm"
                selected={selected}
                onClick={() => update('locations', toggle(value.locations, city))}
              >
                {tCity(city)}
              </Chip>
            );
          })}
        </div>
      </Section>

      <Section title={t('headings.contract')} icon={<Briefcase />}>
        <ul className="space-y-2">
          {CONTRACT_OPTIONS.map((opt) => {
            const label = tContract(opt.value);
            return (
              <li key={opt.value}>
                <div className="flex cursor-pointer items-center gap-2.5 text-sm text-text">
                  <Checkbox
                    size="sm"
                    aria-label={label}
                    checked={value.contractTypes.includes(opt.value)}
                    onChange={() =>
                      update('contractTypes', toggle(value.contractTypes, opt.value))
                    }
                  />
                  <span
                    onClick={() => update('contractTypes', toggle(value.contractTypes, opt.value))}
                    className="cursor-pointer select-none"
                  >
                    {label}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title={t('headings.remote')} icon={<Laptop />}>
        <RadioGroup
          name="remote"
          value={value.remote}
          onChange={(v) => update('remote', v as RemoteFilterValue)}
        >
          <Radio value="all" label={tRemote('all')} />
          <Radio value="remote" label={tRemote('remote')} />
          <Radio value="hybrid" label={tRemote('hybrid')} />
          <Radio value="on_site" label={tRemote('on_site')} />
        </RadioGroup>
      </Section>

      <Section title={t('headings.salary')} icon={<Wallet />}>
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium tabular-nums text-text">
              {formatSalaryShort(value.salary[0])}
            </span>
            <span className="text-text-tertiary">→</span>
            <span className="font-medium tabular-nums text-text">
              {value.salary[1] >= SALARY_MAX ? t('salary.maxPlus') : formatSalaryShort(value.salary[1])}
            </span>
          </div>
          <RangeSlider
            type="dual"
            min={SALARY_MIN}
            max={SALARY_MAX}
            step={5000}
            value={value.salary}
            onChange={(next) => update('salary', next)}
            aria-label={t('salary.sliderAriaLabel')}
            formatValue={formatSalaryShort}
          />
          <p
            id={salaryId}
            className="text-[11px] text-text-tertiary"
          >
            {t('salary.note')}
          </p>
        </div>
      </Section>

      <Section title={t('headings.source')} icon={<Building2 />}>
        <ul className="grid grid-cols-1 gap-2">
          {SOURCE_OPTIONS.map((opt) => {
            const label = tSource(opt.value);
            return (
              <li key={opt.value}>
                <div className="flex cursor-pointer items-center gap-2.5 text-sm text-text">
                  <Checkbox
                    size="sm"
                    aria-label={label}
                    checked={value.sources.includes(opt.value)}
                    onChange={() => update('sources', toggle(value.sources, opt.value))}
                  />
                  <span
                    onClick={() => update('sources', toggle(value.sources, opt.value))}
                    className="cursor-pointer select-none truncate"
                  >
                    {label}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title={t('headings.language')} icon={<Globe2 />}>
        <div className="flex gap-4">
          {LANGUAGE_VALUES.map((lang) => {
            const label = tLanguage(lang);
            return (
              <div key={lang} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  size="sm"
                  aria-label={label}
                  checked={value.languages.includes(lang)}
                  onChange={() => update('languages', toggle(value.languages, lang))}
                />
                <span
                  onClick={() => update('languages', toggle(value.languages, lang))}
                  className="cursor-pointer select-none"
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title={t('headings.postedWithin')} icon={<CalendarRange />}>
        <RadioGroup
          name="postedWithin"
          value={String(value.postedWithin)}
          onChange={(v) =>
            update(
              'postedWithin',
              v === 'all' ? 'all' : (Number(v) as PostedWithinValue),
            )
          }
        >
          <Radio value="1" label={tPosted('1')} />
          <Radio value="7" label={tPosted('7')} />
          <Radio value="30" label={tPosted('30')} />
          <Radio value="all" label={tPosted('all')} />
        </RadioGroup>
      </Section>
    </div>
  );
}
