import type { ReactNode } from 'react';

interface CardProps {
  title?: ReactNode;
  titleId?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
  tone?: 'light' | 'dark';
}

export function Card({
  title,
  titleId,
  actions,
  children,
  className = '',
  as: Tag = 'section',
  tone = 'light',
}: CardProps) {
  const toneClass =
    tone === 'dark'
      ? 'bg-help-surface border-help-line text-help-text'
      : 'bg-surface border-line text-ink';
  return (
    <Tag
      className={`rounded-card border p-4 ${toneClass} ${className}`}
      aria-labelledby={title && titleId ? titleId : undefined}
    >
      {(title ?? actions) ? (
        <div className="mb-3 flex items-start justify-between gap-3">
          {title ? (
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
          ) : (
            <span />
          )}
          {actions}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}
