import { ShieldCheck } from 'lucide-react';
import { OfferLogo } from '@/components/offer-logo';
import { PartnerGoLink } from '@/components/partner-go-link';
import {
  buildIntentComparisonMatrixModel,
  type IntentMatrixKind,
  type IntentMatrixOfferInput,
} from '@/lib/mfo/card-terms-metadata';
import { toSafeAttributionPageSlug } from '@/lib/monetization/contextual-offers';
import { partnerGoHref } from '@/lib/partner-tracking';

export interface IntentComparisonMatrixProps {
  kind: IntentMatrixKind;
  routeSlug: string;
  pageSlug: string;
  offers: readonly IntentMatrixOfferInput[];
  metrikaCounterId?: number | null;
  maxRows?: number;
}

/**
 * Коммерческая SSR-таблица сравнения под живые поисковые запросы Google Топ-10
 * (снятие наличных с кредиток, рефинансирование карт, после банкротства, безработным, СНГ, пенсионерам).
 * Полная 38-ФЗ маркировка: ПСК строго до Ставки тем же кеглем, `rel="nofollow sponsored"`, `erid`, ссылка на официальные условия.
 */
export function IntentComparisonMatrix({
  kind,
  routeSlug,
  pageSlug,
  offers,
  metrikaCounterId,
  maxRows = 6,
}: IntentComparisonMatrixProps) {
  const model = buildIntentComparisonMatrixModel({ kind, routeSlug, offers, maxRows });
  if (!model) return null;

  const safePageSlug = toSafeAttributionPageSlug(pageSlug);

  return (
    <section
      aria-labelledby="intent-comparison-matrix-heading"
      data-intent-comparison-matrix={kind}
      className="mt-8"
    >
      <div className="max-w-3xl">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-800">
          <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
          Сравнение ключевых условий · реестр ЦБ РФ
        </p>
        <h2
          id="intent-comparison-matrix-heading"
          className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl"
        >
          {model.heading}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{model.lead}</p>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table
          data-intent-comparison-table={kind}
          className="w-full min-w-[760px] border-collapse text-left text-xs sm:text-sm"
        >
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr>
              <th scope="col" className="w-[24%] px-3.5 py-3 font-semibold">
                Предложение
              </th>
              <th scope="col" className="w-[18%] px-3.5 py-3 font-semibold">
                {model.columns[0]}
              </th>
              <th scope="col" className="w-[18%] px-3.5 py-3 font-semibold">
                {model.columns[1]}
              </th>
              <th scope="col" className="w-[16%] px-3.5 py-3 font-semibold">
                {model.columns[2]}
              </th>
              <th scope="col" className="w-[14%] px-3.5 py-3 font-semibold">
                ПСК и ставка
              </th>
              <th scope="col" className="w-[10%] px-3.5 py-3 font-semibold">
                Переход
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {model.rows.map((row) => (
              <tr
                key={row.offerId}
                data-intent-matrix-row={row.offerId}
                className="align-top transition hover:bg-slate-50/70"
              >
                <th scope="row" className="px-3.5 py-3 font-semibold text-slate-900">
                  <div className="flex items-start gap-2">
                    <OfferLogo
                      slug={row.slug}
                      title={row.title}
                      category={row.category}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug text-slate-900">{row.title}</p>
                      <p className="mt-0.5 text-[11px] font-normal leading-snug text-slate-500">
                        Реклама · {row.legalEntity} · ИНН {row.inn} · erid: {row.erid}
                      </p>
                    </div>
                  </div>
                </th>
                <td className="px-3.5 py-3 leading-snug text-slate-800">{row.cells[0]}</td>
                <td className="px-3.5 py-3 leading-snug text-slate-800">{row.cells[1]}</td>
                <td className="px-3.5 py-3 leading-snug text-slate-800">{row.cells[2]}</td>
                <td className="px-3.5 py-3 text-xs leading-snug text-slate-800">
                  <p className="font-medium text-slate-900">{row.pskLine}.</p>
                  <p className="mt-0.5 text-slate-700">{row.rateLine}.</p>
                  <a
                    href={row.officialTermsUrl}
                    rel="nofollow sponsored"
                    className="mt-1.5 inline-flex items-center text-[11px] font-medium text-teal-800 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-950"
                  >
                    Изучите все условия кредита (займа)
                  </a>
                </td>
                <td className="px-3.5 py-3">
                  <PartnerGoLink
                    href={partnerGoHref(row.offerId, safePageSlug, 'comparison', row.position)}
                    metrikaCounterId={metrikaCounterId}
                    className="inline-flex min-h-11 w-full min-w-[128px] items-center justify-center rounded-xl bg-teal-800 px-3 py-2 text-center text-xs font-semibold leading-tight text-white shadow-xs transition hover:bg-teal-900"
                  >
                    {row.ctaLabel}
                  </PartnerGoLink>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{model.disclaimer}</p>
    </section>
  );
}
