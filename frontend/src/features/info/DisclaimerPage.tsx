import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/Icon';
import { Card, Notice, PageHeader } from '../../ui/primitives';

/** Disclaimer (§9 /disclaimer). Text comes from i18n keys marked TODO-H1 until human gate H1 approves it. */
export function DisclaimerPage() {
  const { t } = useTranslation();
  return (
    <article className="mx-auto max-w-3xl space-y-4">
      <PageHeader eyebrow={t('info.eyebrow')} title={t('disclaimer.title')} />
      <Notice tone="caution" icon="alert">
        {t('disclaimer.pending')}
      </Notice>
      <Card className="space-y-3 leading-relaxed text-ink-2">
        {(['p1', 'p2', 'p3', 'p4'] as const).map((p) => (
          <p key={p}>{t(`disclaimer.${p}`)}</p>
        ))}
      </Card>
      <a
        href="tel:112"
        className="flex min-h-[64px] items-center justify-center gap-3 rounded-panel bg-emergency px-5 text-lg font-bold text-white shadow"
      >
        <Icon name="phone" size={24} />
        {t('disclaimer.emergency')}
      </a>
    </article>
  );
}
