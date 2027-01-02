'use client';

import { useId, useState, type ReactNode } from 'react';
import {
  BadgePercent,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  LoaderCircle,
  RefreshCw,
  Scale,
  ShieldCheck,
  UserCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import { CbrComplaintsBadge } from '@/components/mfo/cbr-complaints-badge';
import { OfferAdPopover } from '@/components/offer-ad-popover';
import { OfferFeedbackControl } from '@/components/offer-feedback-control';
import { OfferLogo } from '@/components/offer-logo';
import { PartnerGoLink } from '@/components/partner-go-link';
import { PartnerOfferArticle } from '@/components/partner-offer-article';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { formatVerifiedDate, getOfferMatchFacts } from '@/lib/mfo/offer-match-facts';
import type { PublicOffer } from '@/lib/offer-publication';
import { partnerGoHref, type CalcSegment } from '@/lib/partner-tracking';
import { calculatorPaths } from '@/lib/pseo/urls';

const bankruptcyWarning =
  'Банкротство влечет негативные последствия, в том числе ограничения на получение кредита и повторное банкротство в течение пяти лет. Предварительно обратитесь к своему кредитору и в МФЦ.';

const categoryLabels = {
  mfo: 'Микрозайм',
  bfl: 'Услуги по банкротству',
  refinance: 'Рефинансирование',
  credit_card: 'Кредитная карта',
  debit_card: 'Дебетовая карта',
} satisfies Record<PublicOffer['category'], string>;

const rub = new Intl.NumberFormat('ru-RU');

export type OfferCardOffer = PublicOffer &
  Partial<
    Pick<
      PublicMfoOffer,
      'minTermDays' | 'maxTermDays' | 'ageMin' | 'ageMax' | 'payoutMethods' | 'firstLoanPromotion' | 'cbrProfile'
    >
  > & {
    features?: readonly string[];
  };

export interface OfferCompareControl {
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}

type FactKind = 'amount' | 'term' | 'payout' | 'age';

interface OfferFactItem {
  kind: FactKind;
  label: string;
  value: ReactNode;
}

function renderPayoutValue(offer: OfferCardOffer): ReactNode {
  const methods = offer.payoutMethods ?? [];
  const hasMir = methods.includes('card_mir') || methods.length === 0;
  const hasCard =
    methods.some((method) => method === 'card_mir' || method === 'card_visa_mc') ||
    methods.length === 0;
  const hasSbp = methods.includes('sbp') || offer.hasSbp;

  if (offer.category === 'credit_card' || offer.category === 'debit_card') {
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        <span>Онлайн</span>
        <span className="rounded border border-emerald-200 bg-emerald-50 px-1 py-px text-[10px] font-bold leading-tight tracking-tight text-emerald-800">
          МИР
        </span>
        {hasSbp && (
          <span className="rounded border border-indigo-200 bg-indigo-50 px-1 py-px text-[10px] font-bold leading-tight tracking-tight text-indigo-800">
            СБП
          </span>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span>{hasCard ? (hasSbp ? 'Карта' : 'На карту') : 'Перевод'}</span>
      {hasMir && (
        <span className="rounded border border-emerald-200 bg-emerald-50 px-1 py-px text-[10px] font-bold leading-tight tracking-tight text-emerald-800">
          МИР
        </span>
      )}
      {hasSbp && (
        <span className="rounded border border-indigo-200 bg-indigo-50 px-1 py-px text-[10px] font-bold leading-tight tracking-tight text-indigo-800">
          СБП
        </span>
      )}
    </span>
  );
}

function FactIcon({ kind }: { kind: FactKind }) {
  const cls = 'size-3 shrink-0 text-slate-400';
  switch (kind) {
    case 'amount':
      return <Wallet aria-hidden="true" className={cls} />;
    case 'term':
      return <Calendar aria-hidden="true" className={cls} />;
    case 'payout':
      return <CreditCard aria-hidden="true" className={cls} />;
    case 'age':
      return <UserCheck aria-hidden="true" className={cls} />;
  }
}

function offerFacts(offer: OfferCardOffer): OfferFactItem[] {
  if (offer.category === 'bfl') return [];
  const facts: OfferFactItem[] = [];
  if (offer.category === 'debit_card') {
    facts.push({
      kind: 'amount',
      label: 'Обслуживание и бонус',
      value: offer.rateText,
    });
    facts.push({
      kind: 'payout',
      label: 'Оформление',
      value: renderPayoutValue(offer),
    });
    if (offer.ageMin != null && offer.ageMax != null) {
      facts.push({ kind: 'age', label: 'Возраст', value: `${offer.ageMin} – ${offer.ageMax} лет` });
    }
    return facts;
  }
  const amountLabel = offer.category === 'credit_card' ? 'Лимит' : 'Сумма';
  if (offer.minAmountRub > 0) {
    facts.push({
      kind: 'amount',
      label: amountLabel,
      value: `${rub.format(offer.minAmountRub)} – ${rub.format(offer.maxAmountRub)} ₽`,
    });
  } else if (offer.maxAmountRub > 0) {
    facts.push({
      kind: 'amount',
      label: amountLabel,
      value: `до ${rub.format(offer.maxAmountRub)} ₽`,
    });
  }
  if (offer.minTermDays != null && offer.maxTermDays != null) {
    const term =
      offer.minTermDays === offer.maxTermDays
        ? `${offer.minTermDays} дн.`
        : `${offer.minTermDays} – ${offer.maxTermDays} дней`;
    facts.push({ kind: 'term', label: 'Срок', value: term });
  }
  facts.push({
    kind: 'payout',
    label: offer.category === 'credit_card' ? 'Оформление' : 'Получение',
    value: renderPayoutValue(offer),
  });
  if (offer.ageMin != null && offer.ageMax != null) {
    facts.push({ kind: 'age', label: 'Возраст', value: `${offer.ageMin} – ${offer.ageMax} лет` });
  }
  return facts;
}

export function OfferCard({
  offer,
  pageSlug,
  calcSegment,
  position,
  zeroPercentApplied,
  metrikaCounterId,
  compactOnMobile,
  repaymentEstimate,
  application,
  updating,
  showTermsMatch,
  adMarkingInFooter: _adMarkingInFooter,
  compareControl,
  children,
}: {
  offer: OfferCardOffer;
  pageSlug: string;
  calcSegment: CalcSegment;
  position: number;
  zeroPercentApplied?: boolean;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  repaymentEstimate?: ReactNode;
  updating?: boolean;
  showTermsMatch?: boolean;
  adMarkingInFooter?: boolean;
  application?: { label?: string; onActivate: () => void };
  compareControl?: OfferCompareControl;
  children?: ReactNode;
}) {
  void _adMarkingInFooter;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();
  const Article = application ? PartnerOfferArticle : 'article';

  const cbrProfile = offer.category === 'mfo' ? (offer.cbrProfile ?? null) : null;
  const cbrRegNumber = cbrProfile?.regNumber ?? offer.cbrRegistryNumber ?? null;
  const hasCbrInfo = offer.category === 'mfo' && Boolean(cbrRegNumber || cbrProfile);
  const matchFacts = getOfferMatchFacts(offer);
  const complaints = matchFacts.cbrComplaintsBadge;
  const profile = offer.approvalProfile;

  // Короткие бейджи шапки (до 3 штук) с компактными иконками
  type BadgeIconKind = 'shield' | 'percent' | 'zap' | 'card' | 'refinance' | 'bfl' | 'clock';
  const headerBadges: Array<{
    label: string;
    tone: 'emerald' | 'teal' | 'slate';
    icon: BadgeIconKind;
  }> = [];
  if (offer.category === 'mfo') {
    if (cbrProfile) {
      headerBadges.push({ label: cbrProfile.mfoTypeLabel, tone: 'emerald', icon: 'shield' });
    }
    if (zeroPercentApplied) {
      headerBadges.push({
        label: offer.firstLoanPromotion?.availableForRepeat ? '0% в срок' : '0% первый',
        tone: 'teal',
        icon: 'percent',
      });
    }
    if (offer.hasSbp) {
      headerBadges.push({ label: 'СБП', tone: 'slate', icon: 'zap' });
    }
  } else {
    const catIcon: BadgeIconKind =
      offer.category === 'credit_card' || offer.category === 'debit_card'
        ? 'card'
        : offer.category === 'refinance'
          ? 'refinance'
          : 'bfl';
    headerBadges.push({ label: categoryLabels[offer.category], tone: 'slate', icon: catIcon });
    if (offer.hasSbp) headerBadges.push({ label: 'СБП', tone: 'teal', icon: 'zap' });
    if (offer.isRoundTheClock) headerBadges.push({ label: '24/7', tone: 'slate', icon: 'clock' });
  }

  function renderBadgeIcon(icon: BadgeIconKind) {
    switch (icon) {
      case 'shield':
        return <ShieldCheck aria-hidden="true" className="size-3 shrink-0 text-emerald-700" />;
      case 'percent':
        return <BadgePercent aria-hidden="true" className="size-3 shrink-0 text-teal-700" />;
      case 'zap':
        return <Zap aria-hidden="true" className="size-3 shrink-0 text-indigo-600" />;
      case 'card':
        return <CreditCard aria-hidden="true" className="size-3 shrink-0 text-slate-500" />;
      case 'refinance':
        return <RefreshCw aria-hidden="true" className="size-3 shrink-0 text-slate-500" />;
      case 'bfl':
        return <Scale aria-hidden="true" className="size-3 shrink-0 text-slate-500" />;
      case 'clock':
        return <Clock aria-hidden="true" className="size-3 shrink-0 text-slate-500" />;
    }
  }

  const facts = offerFacts(offer);
  const psk = offer.pskText
    .replace(/^(?:ПСК|полная стоимость кредита \(займа\))\s*[·:–-]?\s*/i, '')
    .replace(/(\S)\s+(годовых)$/u, '$1\u00A0$2')
    .replace(/\.+$/, '');
  const bflPsk = offer.pskText.replace(/^ПСК\s*[·:–-]?\s*/i, '').replace(/\.+$/, '');
  const rate = offer.rateText.replace(/^ставка\s+/i, '').replace(/\.+$/, '');

  const formattedTermsDate = formatVerifiedDate(offer.termsVerifiedAt);
  const formattedCbrSyncedDate = cbrProfile ? formatVerifiedDate(cbrProfile.cbrSyncedAt) : null;
  const formattedRegisteredDate = cbrProfile?.registeredAt
    ? formatVerifiedDate(cbrProfile.registeredAt)
    : null;
  const termsFreshnessText = formattedTermsDate
    ? `Условия проверены: ${formattedTermsDate}`
    : 'Дата сверки не указана';

  const ebsToneClass =
    cbrProfile?.ebsPhase === 'mandatory_active'
      ? 'border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100/80'
      : 'border-sky-200 bg-sky-50 text-sky-950 hover:bg-sky-100/80';

  const showHeaderTrustRow =
    offer.category === 'mfo' && Boolean(complaints || cbrProfile?.dossierSlug);

  return (
    <Article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white [overflow-wrap:anywhere]">
      {/* Основная компактная область карточки */}
      <div
        data-offer-click-area={Boolean(application) || undefined}
        className={`${compactOnMobile ? 'p-3 sm:p-4' : 'p-4 sm:p-5'} ${application ? 'cursor-pointer' : ''}`}
      >
        {/* 1. Шапка: Строка 1 — логотип + бренд + короткие бейджи слева, «Реклама ⓘ» справа */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <OfferLogo slug={offer.slug} title={offer.title} category={offer.category} size="md" />
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h4 className="min-w-0 text-lg font-bold leading-tight text-slate-900 sm:text-xl">
                {offer.title}
              </h4>
              {headerBadges.length > 0 && (
                <ul className="flex flex-wrap items-center gap-1">
                  {headerBadges.slice(0, 3).map((badge) => (
                    <li
                      key={badge.label}
                      className={
                        badge.tone === 'emerald'
                          ? 'inline-flex items-center gap-0.5 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-950'
                          : badge.tone === 'teal'
                            ? 'inline-flex items-center gap-0.5 rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-950'
                            : 'inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700'
                      }
                    >
                      {renderBadgeIcon(badge.icon)}
                      {badge.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <OfferAdPopover legalEntity={offer.legalEntity} inn={offer.inn} erid={offer.erid} />
        </div>

        {/* 1. Шапка: Строка 2 — главный маркер доверия (жалобы ЦБ) + Досье ЦБ */}
        {showHeaderTrustRow && (
          <div
            data-offer-trust-row
            onClick={(event) => event.stopPropagation()}
            className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1"
          >
            {complaints && (
              <CbrComplaintsBadge
                indexValue={complaints.indexValue}
                periodLabel={complaints.periodLabel}
                href={complaints.url}
                size="sm"
              />
            )}
            {cbrProfile?.dossierSlug && (
              <a
                href={`/mfo/${cbrProfile.dossierSlug}`}
                className="inline-flex items-center text-xs font-medium text-teal-800 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-950"
              >
                Досье ЦБ →
              </a>
            )}
          </div>
        )}

        {/* 2. Сетка параметров 2×2 + 1-строчный расчёт к возврату (без % ставки!) */}
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center sm:gap-4">
          <div className="min-w-0">
            {facts.length > 0 && (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-xl bg-slate-50 px-2.5 py-2 sm:px-3 sm:py-2.5">
                {facts.map((fact) => (
                  <div key={fact.label} className="min-w-0">
                    <dt className="inline-flex items-center gap-1 text-[11px] leading-tight text-slate-500">
                      <FactIcon kind={fact.kind} />
                      <span>{fact.label}</span>
                      {showTermsMatch && (fact.kind === 'amount' || fact.kind === 'term') && (
                        <span
                          data-offer-term-match
                          className="ml-0.5 inline-flex rounded bg-teal-100 px-0.5 align-middle text-teal-900"
                          title="В пределах условий оффера"
                        >
                          <Check aria-hidden="true" className="size-2.5" />
                          <span className="sr-only">в пределах условий оффера</span>
                        </span>
                      )}
                    </dt>
                    <dd className="mt-0.5 text-xs font-semibold leading-tight text-slate-900 sm:text-sm">
                      {fact.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {repaymentEstimate}
            {children}
          </div>

          {/* 3. Блок действий: CTA во всю ширину + тонкая строка «Показать всё ⌄ | ☐ Сравнить» */}
          <div className="min-w-0">
            <PartnerGoLink
              href={partnerGoHref(offer.id, pageSlug, calcSegment, position)}
              metrikaCounterId={metrikaCounterId}
              onActivate={application?.onActivate}
              className="relative flex min-h-11 w-full items-center justify-center rounded-xl bg-teal-800 px-4 py-2.5 text-center text-sm font-semibold leading-tight text-white shadow-xs transition hover:bg-teal-900 sm:min-h-12"
            >
              <span className={updating ? 'invisible' : undefined}>
                {application?.label ??
                  (offer.category === 'mfo'
                    ? 'Подать заявку онлайн →'
                    : offer.category === 'debit_card'
                      ? 'Оформить карту →'
                      : 'Перейти к предложению →')}
              </span>
              {updating && (
                <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center gap-2">
                  <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" />
                  Пересчитываем…
                </span>
              )}
            </PartnerGoLink>

            <div
              onClick={(event) => event.stopPropagation()}
              className="mt-1.5 flex items-center justify-between gap-2 px-0.5"
            >
              <button
                type="button"
                aria-expanded={detailsOpen}
                aria-controls={detailsId}
                data-offer-details-toggle
                onClick={() => setDetailsOpen((prev) => !prev)}
                className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-teal-800 transition hover:text-teal-950 hover:underline underline-offset-2"
              >
                {detailsOpen ? (
                  <>
                    Свернуть
                    <ChevronUp aria-hidden="true" className="size-3.5 shrink-0" />
                  </>
                ) : (
                  <>
                    Показать всё
                    <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
                  </>
                )}
              </button>

              {compareControl && (
                <label
                  data-offer-compare-checkbox
                  title={
                    compareControl.disabled && !compareControl.selected
                      ? 'Максимум 3 предложения для сравнения'
                      : undefined
                  }
                  className={`inline-flex min-h-9 cursor-pointer select-none items-center gap-1.5 text-xs font-semibold transition ${
                    compareControl.selected
                      ? 'text-teal-900'
                      : compareControl.disabled
                        ? 'cursor-not-allowed text-slate-400'
                        : 'text-slate-700 hover:text-teal-900'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={compareControl.selected}
                    disabled={compareControl.disabled && !compareControl.selected}
                    onChange={compareControl.onToggle}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`grid size-4 shrink-0 place-items-center rounded border transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-700 ${
                      compareControl.selected
                        ? 'border-teal-800 bg-teal-800 text-white'
                        : 'border-slate-400 bg-white text-transparent'
                    }`}
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  <span>{compareControl.selected ? 'В сравнении' : 'Сравнить'}</span>
                </label>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Компактный обязательный блок 38-ФЗ (ВСЕГДА видим, вне спойлера!) */}
      {offer.category === 'bfl' ? (
        <div className="border-t border-slate-200">
          <div className="px-3.5 py-2 text-xs text-slate-600 sm:px-4">
            <p>Полная стоимость кредита (займа) {bflPsk}. Стоимость услуг: {offer.rateText}.</p>
          </div>
          <p className="flex min-h-14 items-center bg-amber-50 px-3.5 py-2.5 text-sm font-medium leading-relaxed text-slate-900 sm:px-4">
            {bankruptcyWarning}
          </p>
          <p className="bg-slate-50 px-3.5 py-1.5 text-[11px] text-slate-500 sm:px-4">
            Реклама · {offer.legalEntity}
          </p>
        </div>
      ) : offer.category === 'debit_card' ? (
        <footer
          data-offer-legal-footer
          data-debit-card-footer
          className="border-t border-slate-200 bg-slate-50/90 px-3 py-2 sm:px-4 sm:py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <a
              href={offer.officialTermsUrl}
              rel="nofollow sponsored"
              className="inline-flex min-h-8 items-center text-xs font-medium leading-snug text-slate-900 underline decoration-slate-400 underline-offset-2 hover:text-teal-800"
            >
              Изучите все условия обслуживания карты на сайте банка
            </a>
            <p className="text-[11px] leading-snug text-slate-500">
              Реклама · {offer.legalEntity} · erid: {offer.erid}
            </p>
          </div>
        </footer>
      ) : (
        <footer
          data-offer-legal-footer
          className="border-t border-slate-200 bg-slate-50/90 px-3 py-2 sm:px-4 sm:py-2.5"
        >
          {/* Строка 1 (ч. 3 ст. 28 38-ФЗ): ПСК строго ДО ставки и тем же кеглем */}
          <p
            data-offer-psk-rate-line
            className="text-xs leading-snug text-slate-700"
          >
            Полная стоимость кредита (займа) {psk}. Ставка {rate}.
          </p>

          {/* Строки 2–3 (ч. 2.1 и ч. 3.1 ст. 28 38-ФЗ): чёткие видимые предупреждения (ориентир ≥5% площади каждое) */}
          <div className="mt-1.5 space-y-1 border-y border-slate-200/80 py-1.5">
            <a
              href={offer.officialTermsUrl}
              rel="nofollow sponsored"
              className="flex min-h-8 items-center text-[13px] font-medium leading-snug text-slate-900 underline decoration-slate-400 underline-offset-2 hover:text-teal-800"
            >
              Изучите все условия кредита (займа)
            </a>
            <p className="flex min-h-8 items-center text-[13px] font-medium leading-snug text-slate-800">
              Оценивайте свои финансовые возможности и риски
            </p>
          </div>

          {/* Строка 4 (ст. 18.1 38-ФЗ): компактная видимая маркировка */}
          <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
            Реклама · {offer.legalEntity}
          </p>
        </footer>
      )}

      {/* 5. Спойлер «Показать всё» (свёрнут по умолчанию, контент ВСЕГДА в SSR HTML!) */}
      <div
        id={detailsId}
        hidden={!detailsOpen}
        aria-hidden={!detailsOpen}
        data-offer-details-panel
        onClick={(event) => event.stopPropagation()}
        className="space-y-2 border-t border-slate-200 bg-white px-3 py-3 text-xs leading-relaxed text-slate-700 sm:px-4"
      >
        {hasCbrInfo && (
          <div data-offer-cbr-bar className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {cbrRegNumber && (
              <span
                className="font-medium text-slate-800"
                title={formattedRegisteredDate ? `В реестре ЦБ РФ с ${formattedRegisteredDate}` : undefined}
              >
                рег. ЦБ №{cbrRegNumber}
                {cbrProfile?.tenureLabel && <> · {cbrProfile.tenureLabel}</>}
              </span>
            )}
            {cbrProfile && (
              <a
                href={calculatorPaths.mfo_checker}
                title="Проверить статус МФО в реестре ЦБ РФ и правила биометрии ЕБС"
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${ebsToneClass}`}
              >
                {cbrProfile.ebsBadge}
              </a>
            )}
          </div>
        )}

        <p className="text-[11px] leading-snug text-slate-600">
          Рекламодатель: {offer.legalEntity} · ИНН {offer.inn} · erid: {offer.erid}
        </p>

        {hasCbrInfo && (
          <div
            data-offer-freshness-dates
            className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600"
          >
            <span>{termsFreshnessText}</span>
            {formattedCbrSyncedDate && <span>Реестр ЦБ: {formattedCbrSyncedDate}</span>}
          </div>
        )}

        {profile && (
          <div className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-700">
            <p className="font-semibold text-slate-900">Кому одобряют / Почему отказ</p>
            <p>Кому подходит: {profile.bestFor.join('; ')}.</p>
            <p>Причины отказа: {profile.rejectReasons.join('; ')}.</p>
          </div>
        )}

        {offer.category !== 'mfo' && offer.features && offer.features.length > 0 && (
          <div className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-700">
            <p className="font-semibold text-slate-900">Особенности программы</p>
            <p>{offer.features.join(' · ')}</p>
          </div>
        )}

        {offer.slug && (
          <OfferFeedbackControl
            offerSlug={offer.slug}
            pageSlug={pageSlug}
            summary={offer.feedbackSummary}
            metrikaCounterId={metrikaCounterId}
            compact
          />
        )}

        {cbrProfile?.dossierSlug && (
          <div className="pt-0.5">
            <a
              href={`/mfo/${cbrProfile.dossierSlug}`}
              className="inline-flex min-h-9 items-center font-semibold text-teal-800 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-950"
            >
              Открыть полное досье в реестре ЦБ →
            </a>
          </div>
        )}
      </div>
    </Article>
  );
}
