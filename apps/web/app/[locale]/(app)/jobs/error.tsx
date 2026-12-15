'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, EmptyState } from '@jobmarket/ui';

export default function JobsError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('jobs.listError');
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6">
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
