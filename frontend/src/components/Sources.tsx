import { useTranslation } from 'react-i18next';
import type { Schemas } from '../api/client';
import { useLanguage } from '../lib/i18n';
import { formatDateTime } from '../lib/format';

type Meta = Schemas['Meta'];

/** meta.sources / attribution wherever upstream data is displayed (PLAN §7.2). */
export function Sources({
  meta,
  tone = 'light',
  className = '',
}: {
  meta: Meta | Meta[];
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const metas = Array.isArray(meta) ? meta : [meta];
  const seen = new Map<string, Schemas['Source']>();
  for (const m of metas) for (const s of m.sources) seen.set(s.name, s);
  const updated = metas
    .map((m) => m.dataUpdatedAt)
    .sort()
    .at(-1);
  const provisional = metas.some((m) => m.provisional);
  const color = tone === 'dark' ? 'text-help-muted' : 'text-muted';
  const link = tone === 'dark' ? 'text-help-accent' : 'text-accent';
  return (
    <footer className={`text-xs ${color} ${className}`} aria-label={t('sources.label')}>
      <span className="font-semibold">{t('sources.title')}:</span>{' '}
      {[...seen.values()].map((s, i) => (
        <span key={s.name}>
          {i > 0 ? ' · ' : ''}
          <a href={s.url} className={`underline ${link}`} target="_blank" rel="noreferrer">
            © {s.name}
          </a>{' '}
          ({s.licence})
        </span>
      ))}
      {updated ? (
        <span> · {t('sources.updated', { time: formatDateTime(updated, lang) })}</span>
      ) : null}
      {provisional ? <span> · {t('sources.provisional')}</span> : null}
    </footer>
  );
}
