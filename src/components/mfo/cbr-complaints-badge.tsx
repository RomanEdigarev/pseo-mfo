import type { ComplaintsTier } from '@/lib/mfo/types';

const TWO_DECIMAL_RU = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface CbrComplaintsBadgeModel {
  tier: ComplaintsTier;
  formattedValue: string | null;
  label: string;
  subtitle: string | null;
  title: string;
  badgeClasses: string;
  dotClasses: string;
}

export function classifyComplaintsBadgeTier(indexValue: number | null): ComplaintsTier {
  if (indexValue === null || !Number.isFinite(indexValue)) return 'unranked';
  if (indexValue <= 1.0) return 'green';
  if (indexValue <= 3.0) return 'yellow';
  return 'red';
}

export function formatComplaintsIndexTwoDecimals(indexValue: number): string {
  return TWO_DECIMAL_RU.format(indexValue);
}

export function resolveCbrComplaintsBadge(
  indexValue: number | null | undefined,
  periodLabel = '2025',
): CbrComplaintsBadgeModel {
  const normalizedValue =
    typeof indexValue === 'number' && Number.isFinite(indexValue) ? indexValue : null;
  const tier = classifyComplaintsBadgeTier(normalizedValue);

  if (tier === 'unranked' || normalizedValue === null) {
    return {
      tier: 'unranked',
      formattedValue: null,
      label: 'Жалобы ЦБ: вне антирэнкинга',
      subtitle: 'низкий уровень обращений',
      title: `Организация не вошла в антирэнкинг обоснованных жалоб Банка России за ${periodLabel} год (низкий уровень обращений).`,
      badgeClasses: 'border-emerald-200 bg-emerald-50/90 text-emerald-950',
      dotClasses: 'bg-emerald-600',
    };
  }

  const formattedValue = formatComplaintsIndexTwoDecimals(normalizedValue);

  if (tier === 'green') {
    return {
      tier: 'green',
      formattedValue,
      label: `Надёжность ЦБ: высокая · ${formattedValue} / 100 тыс.`,
      subtitle: null,
      title: `Индикатор обоснованных жалоб Банка России за ${periodLabel} год: ${formattedValue} на 100 тыс. договоров (зелёная зона, ≤ 1,00).`,
      badgeClasses: 'border-emerald-300 bg-emerald-50 text-emerald-950',
      dotClasses: 'bg-emerald-600',
    };
  }

  if (tier === 'yellow') {
    return {
      tier: 'yellow',
      formattedValue,
      label: `Жалобы ЦБ: средние · ${formattedValue} / 100 тыс.`,
      subtitle: null,
      title: `Индикатор обоснованных жалоб Банка России за ${periodLabel} год: ${formattedValue} на 100 тыс. договоров (средний уровень, 1,01–3,00).`,
      badgeClasses: 'border-amber-300 bg-amber-50 text-amber-950',
      dotClasses: 'bg-amber-500',
    };
  }

  return {
    tier: 'red',
    formattedValue,
    label: `Жалобы ЦБ: повышенные · ${formattedValue} / 100 тыс.`,
    subtitle: null,
    title: `Индикатор обоснованных жалоб Банка России за ${periodLabel} год: ${formattedValue} на 100 тыс. договоров (повышенный уровень, > 3,00).`,
    badgeClasses: 'border-rose-300 bg-rose-50 text-rose-950',
    dotClasses: 'bg-rose-600',
  };
}

export function CbrComplaintsBadge({
  indexValue,
  periodLabel = '2025',
  size = 'md',
  href,
  className = '',
}: {
  indexValue: number | null | undefined;
  periodLabel?: string;
  size?: 'sm' | 'md';
  href?: string;
  className?: string;
}) {
  const model = resolveCbrComplaintsBadge(indexValue, periodLabel);
  const sizeClasses =
    size === 'sm'
      ? 'gap-1.5 rounded-md px-2 py-0.5 text-[11px] leading-snug'
      : 'gap-1.5 rounded-lg px-2.5 py-1 text-xs leading-snug';

  const content = (
    <>
      <span
        aria-hidden="true"
        className={`size-2 shrink-0 rounded-full ${model.dotClasses}`}
      />
      <span className="font-semibold">{model.label}</span>
      {model.subtitle && size === 'md' && (
        <span className="font-normal opacity-80">({model.subtitle})</span>
      )}
    </>
  );

  const baseClass = `inline-flex max-w-full flex-wrap items-center border ${model.badgeClasses} ${sizeClasses} ${className}`.trim();

  if (href) {
    return (
      <a
        href={href}
        rel="nofollow noopener noreferrer"
        target="_blank"
        title={model.title}
        data-cbr-complaints-badge={model.tier}
        className={`${baseClass} transition hover:brightness-95`}
      >
        {content}
      </a>
    );
  }

  return (
    <span
      title={model.title}
      data-cbr-complaints-badge={model.tier}
      className={baseClass}
    >
      {content}
    </span>
  );
}
