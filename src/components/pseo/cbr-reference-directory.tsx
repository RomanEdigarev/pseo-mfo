import Link from 'next/link';
import { ArrowRight, Building2 } from 'lucide-react';
import type { CbrReferenceDirectoryData } from '@/lib/mfo/cbr-reference-directory';
import { formatVerifiedDate } from '@/lib/mfo/offer-match-facts';
import { calculatorPaths } from '@/lib/pseo/urls';

const intFmt = new Intl.NumberFormat('ru-RU');

export function CbrReferenceDirectory({
  data,
}: {
  data: CbrReferenceDirectoryData | null;
}) {
  if (!data || data.items.length === 0) return null;

  const formattedSync = formatVerifiedDate(data.syncedAt);

  return (
    <section
      aria-label="Справочник других действующих МФО из реестра ЦБ РФ"
      data-cbr-reference-directory
      className="mt-6 max-w-4xl"
    >
      <details className="rounded-2xl border border-slate-200 bg-white">
        <summary className="flex min-h-12 cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50/70 sm:px-5 sm:text-base">
          <span className="inline-flex items-center gap-2">
            <Building2 aria-hidden="true" className="size-4 shrink-0 text-teal-800" />
            <span>
              Другие действующие МФО из реестра ЦБ РФ (справочно — ещё {data.items.length}{' '}
              организаций из {intFmt.format(data.totalActiveMfo)} активных)
            </span>
          </span>
          {formattedSync && (
            <span className="text-xs font-normal text-slate-500">
              Реестр ЦБ от {formattedSync}
            </span>
          )}
        </summary>

        <div className="border-t border-slate-200 px-4 py-4 sm:px-5">
          <p className="text-xs leading-relaxed text-slate-600">
            Справочные данные Государственного реестра МФО Банка России. Записи ниже не являются
            рекламой и не содержат партнёрских ссылок.
          </p>

          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  <th scope="col" className="p-2.5 font-semibold">Организация</th>
                  <th scope="col" className="p-2.5 font-semibold">Вид / ЕБС</th>
                  <th scope="col" className="p-2.5 font-semibold">Регномер ЦБ и стаж</th>
                  <th scope="col" className="p-2.5 font-semibold">Официальный сайт</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.items.map((item) => (
                  <tr key={item.regNumber} className="align-top">
                    <td className="p-2.5">
                      <p className="font-semibold text-slate-900">{item.name}</p>
                      {item.inn && <p className="mt-0.5 text-[11px] text-slate-500">ИНН {item.inn}</p>}
                    </td>
                    <td className="p-2.5">
                      <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-950">
                        {item.mfoTypeLabel}
                      </span>
                      <p className="mt-1 text-[11px] text-slate-600">{item.ebsBadge}</p>
                    </td>
                    <td className="p-2.5">
                      <p className="font-mono text-slate-800">№{item.regNumber}</p>
                      {item.tenureLabel && (
                        <p className="mt-0.5 text-[11px] text-slate-600">{item.tenureLabel}</p>
                      )}
                    </td>
                    <td className="p-2.5 font-mono text-slate-700">
                      {item.officialDomain ?? 'Не указан в реестре'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4">
            <Link
              href={calculatorPaths.mfo_checker}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-900"
            >
              Проверить любую МФО по ИНН или сайту в полном реестре ЦБ
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </div>
        </div>
      </details>
    </section>
  );
}
