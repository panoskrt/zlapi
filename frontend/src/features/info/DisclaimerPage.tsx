import { useTranslation } from 'react-i18next';

/** Disclaimer text comes from i18n keys marked TODO-H1 until the human gate H1 approves it. */
export function DisclaimerPage() {
  const { t } = useTranslation();
  const paragraphs = ['p1', 'p2', 'p3', 'p4'] as const;
  return (
    <article className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">{t('disclaimer.title')}</h1>
      <p className="rounded-card border border-caution bg-caution-soft p-3 text-sm text-caution-text">
        {t('disclaimer.pending')}
      </p>
      {paragraphs.map((p) => (
        <p key={p} className="leading-relaxed">
          {t(`disclaimer.${p}`)}
        </p>
      ))}
      <p className="text-lg font-bold text-emergency">{t('disclaimer.emergency')}</p>
    </article>
  );
}
