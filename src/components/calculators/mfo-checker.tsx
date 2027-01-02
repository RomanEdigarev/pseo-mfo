'use client';

import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Fingerprint,
  Globe,
  Loader2,
  Search,
  SearchX,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import type { OfferCardOffer } from '@/components/offer-card';
import type { MfoCheckCard, MfoCheckResponse, MfoCheckVerdict } from '@/lib/cbr/check-mfo';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import {
  getContextualOfferCopy,
  pickCheckerResultOffers,
} from '@/lib/monetization/contextual-offers';
import { calculatorPaths, documentBuilderPath, pseoPath } from '@/lib/pseo/urls';

const QUICK_EXAMPLES = [
  { label: 'ИНН: 7325081622', query: '7325081622' },
  { label: 'Сайт: migcredit.ru', query: 'migcredit.ru' },
  { label: 'Название: Быстроденьги', query: 'Быстроденьги' },
  { label: 'Клон: zaim-podbor-24.ru', query: 'zaim-podbor-24.ru' },
] as const;

const PROMISE_CHECKS = [
  {
    id: 'paidSelection',
    label: 'Сайт просит привязать карту и списывает деньги за «подбор займа» или подписку',
    hint: 'Легальные МФО из реестра ЦБ РФ никогда не берут плату за рассмотрение заявки или подбор предложений — так работают платные брокеры.',
  },
  {
    id: 'noEbsPromise',
    label: 'Обещают онлайн-займ «без ЕБС и биометрии» в МФК сейчас или в любой МКК с 01.03.2027',
    hint: 'По 545-ФЗ дистанционная выдача в МФК требует ЕБС с 01.03.2026, а в МКК — с 01.03.2027. Без биометрии легальный займ возможен только в офисе.',
  },
  {
    id: 'missingRequisites',
    label: 'В подвале сайта нет полного наименования, ИНН, ОГРН и регномера ЦБ РФ',
    hint: 'Действующая МФО обязана раскрывать свои реквизиты и домен. Отсутствие ИНН или подмена чужими данными — типичный признак нелегального кредитора.',
  },
] as const;

type PromiseCheckId = (typeof PROMISE_CHECKS)[number]['id'];

function formatRuDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

function getVerdictTheme(verdict: MfoCheckVerdict) {
  switch (verdict) {
    case 'ACTIVE_OFFICIAL':
      return {
        box: 'border-emerald-300 bg-emerald-50 text-emerald-950',
        badge: 'bg-emerald-700 text-white',
        badgeText: 'Действующая МФО в реестре ЦБ',
        Icon: ShieldCheck,
      };
    case 'BLACKLIST_WARNING':
      return {
        box: 'border-red-300 bg-red-50 text-red-950',
        badge: 'bg-red-700 text-white',
        badgeText: 'Чёрный список ЦБ РФ',
        Icon: ShieldAlert,
      };
    case 'EXCLUDED_FROM_REGISTRY':
      return {
        box: 'border-amber-300 bg-amber-50 text-amber-950',
        badge: 'bg-amber-700 text-white',
        badgeText: 'Исключена из реестра ЦБ',
        Icon: AlertTriangle,
      };
    case 'DOMAIN_MISMATCH_CLONE':
      return {
        box: 'border-orange-300 bg-orange-50 text-orange-950',
        badge: 'bg-orange-700 text-white',
        badgeText: 'Домен не подтверждён — риск клона/брокера',
        Icon: AlertTriangle,
      };
    case 'NOT_FOUND':
      return {
        box: 'border-slate-300 bg-slate-50 text-slate-900',
        badge: 'bg-slate-700 text-white',
        badgeText: 'Не найдено в базах ЦБ',
        Icon: SearchX,
      };
  }
}

function getCardBadge(card: MfoCheckCard) {
  if (card.cardType === 'ACTIVE_OFFICIAL') {
    const typeLabel =
      card.mfoType === 'mfk'
        ? 'Действующая МФК'
        : card.mfoType === 'mkk'
          ? 'Действующая МКК'
          : 'Действующая МФО';
    return {
      className: 'bg-emerald-100 text-emerald-900 border-emerald-200',
      label: typeLabel,
    };
  }
  if (card.cardType === 'BLACKLIST_WARNING') {
    return {
      className: 'bg-red-100 text-red-900 border-red-200',
      label: card.isLiquidated ? 'Чёрный список ЦБ (закрыта)' : 'Чёрный список ЦБ РФ',
    };
  }
  return {
    className: 'bg-amber-100 text-amber-900 border-amber-200',
    label: 'Исключена из реестра ЦБ',
  };
}

function CopyRequisiteButton({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={() => {
        void handleCopy();
      }}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs font-medium text-slate-800 transition hover:border-teal-600 hover:bg-teal-50"
      aria-label={`Скопировать ${label}: ${value}`}
    >
      <span className="text-slate-500">{label}:</span>
      <span className="font-mono font-semibold text-slate-900">{value}</span>
      {copied ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
      )}
    </button>
  );
}

export function MfoChecker({
  initialQuery = '',
  partnerMfoOffers = [],
  fallbackOffers = [],
  metrikaCounterId = null,
}: {
  initialQuery?: string;
  partnerMfoOffers?: readonly PublicMfoOffer[];
  fallbackOffers?: readonly OfferCardOffer[];
  metrikaCounterId?: number | null;
}) {
  const [query, setQuery] = useState<string>(initialQuery);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MfoCheckResponse | null>(null);
  const [promiseFlags, setPromiseFlags] = useState<Record<PromiseCheckId, boolean>>({
    paidSelection: false,
    noEbsPromise: false,
    missingRequisites: false,
  });

  const abortRef = useRef<AbortController | null>(null);

  const runCheck = useCallback(async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (trimmed.length < 2) {
      setError('Введите минимум 2 символа: ИНН, ОГРН, регномер ЦБ, адрес сайта или название.');
      setResult(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/tools/check-mfo?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      });
      const payload = (await response.json()) as MfoCheckResponse & { error?: string };

      if (!response.ok) {
        setError(payload.error ?? 'Не удалось выполнить проверку. Повторите попытку.');
        setResult(null);
        return;
      }

      setResult(payload);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Ошибка сети при обращении к сервису проверки. Повторите попытку.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery.trim().length >= 2) {
      void runCheck(initialQuery);
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [initialQuery, runCheck]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runCheck(query);
  };

  const handleExampleClick = (exampleQuery: string) => {
    setQuery(exampleQuery);
    void runCheck(exampleQuery);
  };

  const togglePromise = (id: PromiseCheckId) => {
    setPromiseFlags((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeFlagCount = Object.values(promiseFlags).filter(Boolean).length;

  return (
    <div className="mt-6 max-w-4xl space-y-6">
      {/* Поисковая форма */}
      <section
        aria-label="Поиск по реестру МФО и чёрному списку ЦБ РФ"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <label htmlFor="mfo-check-input" className="block text-sm font-semibold text-slate-900">
            Введите ИНН, ОГРН, регномер ЦБ, сайт, Telegram-канал или название организации
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="mfo-check-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                maxLength={120}
                placeholder="Например: 7325081622, migcredit.ru, t.me/... или название МФО"
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-800 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-900 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Проверяем…
                </>
              ) : (
                'Проверить в ЦБ'
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-slate-500">Примеры:</span>
            {QUICK_EXAMPLES.map((example) => (
              <button
                key={example.query}
                type="button"
                onClick={() => handleExampleClick(example.query)}
                className="min-h-11 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-700 hover:bg-teal-50 hover:text-teal-950"
              >
                {example.label}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900"
          >
            {error}
          </div>
        )}

        {/* Результаты проверки */}
        {result && (
          <div className="mt-5 space-y-4" aria-live="polite">
            {(() => {
              const theme = getVerdictTheme(result.verdict);
              const Icon = theme.Icon;
              return (
                <div className={`rounded-xl border p-4 ${theme.box}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${theme.badge}`}
                    >
                      {theme.badgeText}
                    </span>
                    {result.syncedAt && (
                      <span className="ml-auto text-xs opacity-75">
                        База ЦБ от {formatRuDate(result.syncedAt)}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-lg font-semibold leading-snug">{result.summaryTitle}</h2>
                  <p className="mt-1 text-sm leading-relaxed opacity-90">{result.summaryDetail}</p>
                </div>
              );
            })()}

            {/* Подсказка по потенциальному клону / брокеру */}
            {result.cloneHint && (
              <div className="rounded-xl border border-orange-200 bg-white p-4 text-sm text-slate-800">
                <p className="font-semibold text-orange-950">
                  Домен <span className="font-mono">{result.cloneHint.queriedDomain}</span> не
                  подтверждён в реестре МФО ЦБ РФ
                </p>
                {result.cloneHint.similarActiveMfo.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Похожие действующие МФО и их официальные домены:
                    </p>
                    <ul className="space-y-1.5">
                      {result.cloneHint.similarActiveMfo.map((item) => (
                        <li
                          key={item.regNumber}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                        >
                          <span className="font-semibold text-slate-900">{item.name}</span>{' '}
                          <span className="text-slate-500">(рег. № {item.regNumber})</span>
                          {item.officialDomains.length > 0 && (
                            <div className="mt-1 text-emerald-900">
                              Официальный сайт: {item.officialDomains.join(', ')}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Карточки совпадений */}
            {result.cards.length > 0 && (
              <div className="space-y-4">
                {result.cards.map((card, idx) => {
                  const badge = getCardBadge(card);
                  const key = `${card.cardType}-${card.regNumber ?? card.inn ?? card.title}-${idx}`;

                  return (
                    <article
                      key={key}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <h3 className="mt-2 break-words text-lg font-semibold text-slate-900">
                            {card.title}
                          </h3>
                          {card.subtitle && (
                            <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">
                              {card.subtitle}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Копируемые реквизиты */}
                      {(card.inn || card.ogrn || card.regNumber) && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {card.inn && <CopyRequisiteButton label="ИНН" value={card.inn} />}
                          {card.regNumber && (
                            <CopyRequisiteButton label="Рег. № ЦБ" value={card.regNumber} />
                          )}
                          {card.ogrn && <CopyRequisiteButton label="ОГРН" value={card.ogrn} />}
                        </div>
                      )}

                      {/* Официальные домены или домены/соцсети из ЧС */}
                      {card.domains.length > 0 && (
                        <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
                          <p className="flex items-center gap-1.5 font-semibold text-slate-700">
                            <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {card.cardType === 'BLACKLIST_WARNING'
                              ? 'Связанные сайты из списка ЦБ РФ:'
                              : 'Официальные домены из реестра ЦБ РФ:'}
                          </p>
                          <ul className="mt-1.5 flex flex-wrap gap-1.5">
                            {card.domains.map((dom) => (
                              <li
                                key={dom.punycode}
                                className={`break-all rounded-md border px-2 py-0.5 font-mono text-xs ${
                                  card.cardType === 'BLACKLIST_WARNING'
                                    ? 'border-red-200 bg-red-50 text-red-900'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-950'
                                }`}
                              >
                                {dom.unicode}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {card.socialHandles.length > 0 && (
                        <div className="mt-2.5 rounded-lg border border-red-200 bg-red-50/70 p-3 text-xs text-red-950">
                          <p className="font-semibold">Аккаунты и каналы из предупредительного списка:</p>
                          <p className="mt-1 break-all font-mono">{card.socialHandles.join(', ')}</p>
                        </div>
                      )}

                      {/* Признаки нелегальной деятельности */}
                      {card.signs.length > 0 && (
                        <div className="mt-3 text-xs text-red-900">
                          <span className="font-semibold">Признаки ЦБ РФ: </span>
                          {card.signs.join('; ')}
                        </div>
                      )}

                      {/* Динамический блок ЕБС-2027 */}
                      {card.ebsStatus && (
                        <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-sm text-teal-950">
                          <div className="flex flex-wrap items-center gap-2">
                            <Fingerprint className="h-4 w-4 shrink-0 text-teal-800" aria-hidden="true" />
                            <span className="text-xs font-semibold uppercase tracking-wide text-teal-900">
                              Биометрия ЕБС-2027 · {card.ebsStatus.badge}
                            </span>
                          </div>
                          <p className="mt-1.5 font-semibold leading-snug">{card.ebsStatus.headline}</p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-700">
                            {card.ebsStatus.detail}
                          </p>
                        </div>
                      )}

                      {/* Даты, адрес, контакты */}
                      <dl className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                        {card.registeredAt && (
                          <div>
                            <dt className="inline font-medium text-slate-500">В реестре с: </dt>
                            <dd className="inline font-medium text-slate-800">
                              {formatRuDate(card.registeredAt)}
                            </dd>
                          </div>
                        )}
                        {card.excludedAt && (
                          <div>
                            <dt className="inline font-medium text-slate-500">Исключена: </dt>
                            <dd className="inline font-semibold text-amber-900">
                              {formatRuDate(card.excludedAt)}
                            </dd>
                          </div>
                        )}
                        {card.addedAt && (
                          <div>
                            <dt className="inline font-medium text-slate-500">В списке ЦБ с: </dt>
                            <dd className="inline font-semibold text-red-900">
                              {formatRuDate(card.addedAt)}
                            </dd>
                          </div>
                        )}
                        {card.phone && (
                          <div>
                            <dt className="inline font-medium text-slate-500">Телефон: </dt>
                            <dd className="inline text-slate-800">{card.phone}</dd>
                          </div>
                        )}
                        {card.address && (
                          <div className="sm:col-span-2">
                            <dt className="inline font-medium text-slate-500">Адрес: </dt>
                            <dd className="inline break-words text-slate-800">{card.address}</dd>
                          </div>
                        )}
                      </dl>

                      {/* Ссылка на первоисточник ЦБ РФ */}
                      <div className="mt-3 border-t border-slate-100 pt-2.5 text-xs">
                        <a
                          href={
                            card.cardType === 'BLACKLIST_WARNING'
                              ? 'https://cbr.ru/inside/warning-list/'
                              : 'https://cbr.ru/microfinance/registry/'
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1 font-medium text-teal-800 underline underline-offset-4 hover:text-teal-950"
                        >
                          {card.cardType === 'BLACKLIST_WARNING'
                            ? 'Открыть официальный список нелегалов на cbr.ru'
                            : 'Перепроверить в официальном реестре МФО на cbr.ru'}
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {(() => {
              const matchedOffers = pickCheckerResultOffers({
                allPartnerMfo: partnerMfoOffers,
                fallbackOffers,
                queriedInns: result.cards.map((card) => card.inn),
                limit: 3,
              });
              if (matchedOffers.length === 0) return null;
              const isRiskVerdict = result.verdict !== 'ACTIVE_OFFICIAL';
              const copy = getContextualOfferCopy(isRiskVerdict ? 'anti_broker' : 'mfo_alternative');
              return (
                <ContextualOfferStrip
                  offers={matchedOffers}
                  pageSlug="proverit-mfo"
                  calcSegment="mfo_checker"
                  heading={
                    isRiskVerdict
                      ? 'Безопасные прямые альтернативы из реестра ЦБ РФ'
                      : copy.heading
                  }
                  subheading={
                    isRiskVerdict
                      ? 'Действующие кредиторы из госреестра Банка России и банковские карты — подача заявки напрямую без платных подписок.'
                      : copy.subheading
                  }
                  ctaHref={copy.ctaHref}
                  ctaLabel={copy.ctaLabel}
                  metrikaCounterId={metrikaCounterId}
                  layout="grid"
                />
              );
            })()}
          </div>
        )}
      </section>

      {!result && fallbackOffers.length > 0 && (() => {
        const copy = getContextualOfferCopy('mfo_alternative');
        return (
          <ContextualOfferStrip
            offers={fallbackOffers}
            pageSlug="proverit-mfo"
            calcSegment="mfo_checker"
            heading={copy.heading}
            subheading={copy.subheading}
            ctaHref={copy.ctaHref}
            ctaLabel={copy.ctaLabel}
            metrikaCounterId={metrikaCounterId}
            layout="grid"
          />
        );
      })()}

      {/* Интерактивный мини-чек «Проверка обещаний сайта» */}
      <section
        aria-labelledby="promise-checker-title"
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
      >
        <h2 id="promise-checker-title" className="text-lg font-semibold text-slate-900">
          Быстрая проверка обещаний сайта (3 красных флага)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Отметьте пункты, которые встретились на сайте кредитора или в переписке, чтобы оценить риск
          платного брокера или нелегальной схемы.
        </p>

        <div className="mt-4 space-y-2.5">
          {PROMISE_CHECKS.map((item) => {
            const checked = promiseFlags[item.id];
            return (
              <label
                key={item.id}
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                  checked
                    ? 'border-red-300 bg-red-50/70'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => togglePromise(item.id)}
                  className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-red-700 focus:ring-red-600"
                />
                <span className="min-w-0 text-sm">
                  <span className="block font-medium text-slate-900">{item.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                    {item.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        <div
          className={`mt-4 rounded-xl border p-3.5 text-sm ${
            activeFlagCount >= 2
              ? 'border-red-300 bg-red-50 text-red-950'
              : activeFlagCount === 1
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {activeFlagCount >= 2 ? (
            <p>
              <strong>Критический риск ({activeFlagCount} из 3):</strong> сайт имеет выраженные признаки
              платного сервиса подбора займов или нелегального кредитора. Не вводите данные карты,
              не оплачивайте «активацию личного кабинета» и не отправляйте фото паспорта.
            </p>
          ) : activeFlagCount === 1 ? (
            <p>
              <strong>Повышенный риск (1 из 3):</strong> перед любыми действиями проверьте точный ИНН и
              домен в поиске выше и убедитесь, что вы подписываете договор займа, а не договор на
              платные информационные услуги.
            </p>
          ) : (
            <p>
              Красные флаги не отмечены. Тем не менее всегда сверяйте точный домен, ИНН и регномер ЦБ РФ
              в договоре перед подтверждением заявки.
            </p>
          )}
        </div>
      </section>

      {/* Безопасные дальнейшие шаги */}
      <section
        aria-labelledby="safe-next-steps"
        className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6"
      >
        <h2 id="safe-next-steps" className="text-base font-semibold text-slate-900">
          Полезные инструменты и безопасные шаги
        </h2>
        <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
          <li>
            <Link
              href={calculatorPaths.mfo_eligibility}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-teal-900 transition hover:border-teal-600 hover:bg-teal-50"
            >
              Проверить лимиты 545-ФЗ, самозапрет и ЕБС
            </Link>
          </li>
          <li>
            <Link
              href={documentBuilderPath}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-teal-900 transition hover:border-teal-600 hover:bg-teal-50"
            >
              Конструктор жалоб в ЦБ РФ и отказов от услуг
            </Link>
          </li>
          <li>
            <Link
              href={pseoPath('mfo_intent', 'kreditnye-karty-s-lgotnym-periodom')}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-teal-900 transition hover:border-teal-600 hover:bg-teal-50"
            >
              Банковская альтернатива: карты с льготным периодом
            </Link>
          </li>
          <li>
            <Link
              href={pseoPath('mfo_intent', 'bez-biometrii')}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-teal-900 transition hover:border-teal-600 hover:bg-teal-50"
            >
              Как оформить займ без биометрии в рамках закона
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}
