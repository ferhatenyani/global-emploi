'use client';

import { AlertCircle, ArrowLeft, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, EmptyState } from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';

export default function JobDetailError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('jobs.detailError');
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <Link
        href="/jobs"
        className="mb-8 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
        {t('back')}
      </Link>
      <EmptyState
        icon={<AlertCircle />}
        title={t('title')}
        description={t('description')}
        action={
          <Button variant="secondary" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={reset}>
            {t('retry')}
          </Button>
        }
      />
    </div>
  );
}
