import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from '../../ui/Icon';
import { Card, LinkButton, PageHeader } from '../../ui/primitives';

const SECTIONS: {
  key: 'route' | 'time' | 'grade' | 'window' | 'wildlife' | 'rescue' | 'privacy';
  icon: IconName;
}[] = [
  { key: 'route', icon: 'route' },
  { key: 'time', icon: 'clock' },
  { key: 'grade', icon: 'mountain' },
  { key: 'window', icon: 'sun' },
  { key: 'wildlife', icon: 'paw' },
  { key: 'rescue', icon: 'phone' },
  { key: 'privacy', icon: 'bookmark' },
];

/** Methodology (§9 /about). */
export function AboutPage() {
  const { t } = useTranslation();
  return (
    <article className="mx-auto max-w-4xl">
      <PageHeader eyebrow={t('info.eyebrow')} title={t('about.title')}>
        {t('about.intro')}
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.key} as="section" aria-labelledby={`about-${s.key}`}>
            <h2 id={`about-${s.key}`} className="flex items-center gap-2 font-bold">
              <span className="flex h-8 w-8 items-center justify-center rounded-pill bg-accent-soft text-accent">
                <Icon name={s.icon} size={16} />
              </span>
              {t(`about.${s.key}.title`)}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{t(`about.${s.key}.body`)}</p>
          </Card>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <LinkButton to="/data" icon="globe">
          {t('shell.data')}
        </LinkButton>
        <LinkButton to="/disclaimer" icon="info">
          {t('shell.disclaimer')}
        </LinkButton>
      </div>
    </article>
  );
}
