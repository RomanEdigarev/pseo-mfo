import Link from 'next/link';
import { formatVerifiedDate } from '@/lib/mfo/offer-match-facts';
import { sitePaths } from '@/lib/pseo/urls';

export function ProvenanceBadge({
  verifiedAt,
  className = '',
}: {
  verifiedAt?: string | null;
  className?: string;
}) {
  const formatted = formatVerifiedDate(verifiedAt);
  const dateLabel = formatted ? `Свежие данные от ${formatted}` : 'Дата сверки не указана';

  return (
    <aside
      aria-label="Источники и методика проверки"
      className={`rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs leading-relaxed text-slate-600 ${className}`.trim()}
    >
      <span>Источники: реестр ЦБ РФ и официальные тарифы кредиторов</span>
      <span aria-hidden="true"> · </span>
      <span>{dateLabel}</span>
      <span aria-hidden="true"> · </span>
      <Link href={sitePaths.methodology} className="font-medium text-teal-900 underline underline-offset-2">
        Методика
      </Link>
    </aside>
  );
}
