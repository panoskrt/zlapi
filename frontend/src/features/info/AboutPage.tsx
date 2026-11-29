import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

const SECTIONS = ['route', 'time', 'grade', 'window', 'wildlife', 'rescue', 'privacy'] as const;

export function AboutPage() {
  const { t } = useTranslation();
  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{t('about.title')}</h1>
        <p className="mt-1 text-ink-2">{t('about.intro')}</p>
      </header>
      {SECTIONS.map((s) => (
        <section key={s} aria-labelledby={`about-${s}`}>
          <h2 id={`about-${s}`} className="text-lg font-semibold">
            {t(`about.${s}.title`)}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{t(`about.${s}.body`)}</p>
        </section>
      ))}
      <p className="text-sm">
        <Link to="/data" className="text-accent underline">
          {t('nav.data')}
        </Link>{' '}
        ·{' '}
        <Link to="/disclaimer" className="text-accent underline">
          {t('nav.disclaimer')}
        </Link>
      </p>
    </article>
  );
}
