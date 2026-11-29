import { useTranslation } from 'react-i18next';

/** Renders meta.warnings codes through i18n (`warnings.<code>`). Unknown codes fall back to a generic line. */
export function Warnings({ codes, tone = 'light' }: { codes: string[]; tone?: 'light' | 'dark' }) {
  const { t, i18n } = useTranslation();
  const unique = [...new Set(codes)];
  if (unique.length === 0) return null;
  const box =
    tone === 'dark'
      ? 'border-help-line bg-help-surface text-help-text'
      : 'border-caution bg-caution-soft text-caution-text';
  return (
    <ul
      className={`space-y-1 rounded-card border px-3 py-2 text-sm ${box}`}
      aria-label={t('warnings.label')}
    >
      {unique.map((code) => (
        <li key={code}>
          <span aria-hidden="true">⚠ </span>
          {i18n.exists(`warnings.${code}`)
            ? t(`warnings.${code}`)
            : t('warnings.generic', { code })}
        </li>
      ))}
    </ul>
  );
}
