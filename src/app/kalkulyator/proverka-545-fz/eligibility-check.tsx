'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  buildEligibilityShareUrl,
  periodValueToRegime,
  regimeToPeriodValue,
  type EligibilityUrlState,
} from '@/lib/finance/eligibility-url-state';
import { checkOnlineMfoEligibility, getExpensiveCreditThreshold, type OnlineMfoCheckInput } from '@/lib/finance/mfo-scoring';

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-slate-900';
const bodyLink = 'font-medium text-teal-900 underline underline-offset-2';

function YesNo({ label, value, onChange }: { label: string; value?: boolean; onChange: (value: boolean | undefined) => void }) {
  return (
    <label className="min-w-0">
      {label}
      <select className={field} value={value === undefined ? '' : String(value)} onChange={(event) =>
        onChange(event.target.value === '' ? undefined : event.target.value === 'true')}>
        <option value="">Не знаю</option><option value="false">Нет</option><option value="true">Да</option>
      </select>
    </label>
  );
}

const blockers = {
  self_ban: 'Действующий самозапрет охватывает онлайн-займы МФО.',
  biometrics: 'Для дистанционного оформления у этого типа МФО нужна биометрия в ЕБС.',
  fraud_database: 'При подтверждённой записи в базе о мошеннических операциях МФО отказывает в заключении договора.',
  expensive_count: 'Число непогашенных договоров с ПСК выше порога достигло лимита.',
  expensive_wait: 'Действует трёхдневный период охлаждения по 545-ФЗ: после погашения договора с ПСК выше 100% ещё не наступил четвёртый календарный день.',
};
const unanswered = {
  self_ban: 'Проверьте, действует ли самозапрет для онлайн-займов МФО.',
  biometrics: 'Уточните статус биометрии в ЕБС.',
  fraud_database: 'Уточните причину ограничения у кредитора или обратитесь в Банк России. Чекер не получает сведения из базы.',
  expensive_limit: 'Для вывода по 545-ФЗ нужны ПСК нового договора и сведения о дорогих договорах.',
};

function subtractDaysIso(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() - days);
  return base.toISOString().slice(0, 10);
}

export function EligibilityCheck({ today, initialState }: { today: string; initialState?: EligibilityUrlState }) {
  const initialPeriod = regimeToPeriodValue(initialState?.regime);
  const initialAppDate = initialPeriod === 'now' ? today : initialPeriod;
  const [period, setPeriod] = useState(initialPeriod);
  const [lender, setLender] = useState<OnlineMfoCheckInput['lender']>('mcc');
  const [active, setActive] = useState(
    initialState?.activeExpensiveLoans !== undefined ? String(initialState.activeExpensiveLoans) : '',
  );
  const [psk, setPsk] = useState(
    initialState?.pskPct !== undefined ? String(initialState.pskPct) : '',
  );
  const [settlement, setSettlement] = useState(
    initialState?.daysSinceClose !== undefined ? 'date' : 'unknown',
  );
  const [settlementDate, setSettlementDate] = useState(
    initialState?.daysSinceClose !== undefined ? subtractDaysIso(initialAppDate, initialState.daysSinceClose) : '',
  );
  const [hasBiometrics, setBiometrics] = useState<boolean | undefined>(
    initialState?.hasEbs === undefined ? undefined : initialState.hasEbs === 'yes',
  );
  const [hasSelfBan, setSelfBan] = useState<boolean | undefined>(
    initialState?.hasSelfBan === undefined ? undefined : initialState.hasSelfBan === 'yes',
  );
  const [fraudDatabase, setFraudDatabase] = useState<OnlineMfoCheckInput['fraudDatabase']>(
    initialState?.fincertRisk === 'yes' ? 'confirmed' : initialState?.fincertRisk === 'no' ? 'no' : 'unknown',
  );
  const [copied, setCopied] = useState(false);
  const applicationDate = period === 'now' ? today : period;
  const threshold = getExpensiveCreditThreshold(applicationDate);
  const result = checkOnlineMfoEligibility({ applicationDate, lender, hasBiometrics, hasSelfBan, fraudDatabase,
    pskPct: psk === '' ? undefined : Number(psk), activeExpensiveCount: active === '' ? undefined : Number(active),
    lastExpensiveSettlement: threshold === 100 ? (settlement === 'none' ? null : settlement === 'date' ? settlementDate || undefined : undefined) : undefined,
  });
  const canCompare = result && !result.blockers.some((code) => code === 'self_ban' || code === 'fraud_database') &&
    !result.unknown.includes('self_ban') && fraudDatabase === 'no';

  function changePeriod(value: string) {
    const nextDate = value === 'now' ? today : value;
    if (getExpensiveCreditThreshold(nextDate) !== threshold) setActive('');
    setPeriod(value);
  }

  return (
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 sm:p-6">
        <label className="min-w-0 sm:col-span-2">Период проверки
          <select className={field} value={period} onChange={(event) => changePeriod(event.target.value)}>
            <option value="now">Действующие нормы</option>
            <option value="2027-03-01">Март 2027 · ЕБС для МКК</option>
            <option value="2027-04-01">С апреля 2027 · ЕБС и порог 100%</option>
          </select>
        </label>
        <label className="min-w-0">Тип кредитора
          <select className={field} value={lender} onChange={(event) => setLender(event.target.value === 'mfc' ? 'mfc' : 'mcc')}>
            <option value="mcc">МКК</option><option value="mfc">МФК</option>
          </select>
        </label>
        <label className="min-w-0">ПСК нового займа, % годовых
          <input className={field} type="number" min="0" step="0.001" value={psk} onChange={(event) => setPsk(event.target.value)} />
        </label>
        {threshold && <label className="min-w-0 sm:col-span-2">Действующие кредиты и займы с ПСК выше {threshold}%
          <input className={field} type="number" min="0" step="1" placeholder="Не знаю" value={active} onChange={(event) => setActive(event.target.value)} />
        </label>}
        {threshold === 100 && <label className="min-w-0 sm:col-span-2">Последнее полное погашение договора с ПСК выше 100%
          <select className={field} value={settlement} onChange={(event) => setSettlement(event.target.value)}>
            <option value="unknown">Не знаю</option><option value="none">Таких погашений не было</option><option value="date">Указать дату</option>
          </select>
        </label>}
        {threshold === 100 && settlement === 'date' && <label className="min-w-0 sm:col-span-2">Дата полного погашения
          <input className={field} type="date" max={applicationDate} value={settlementDate} onChange={(event) => setSettlementDate(event.target.value)} />
        </label>}
        <YesNo label="Есть биометрия в ЕБС?" value={hasBiometrics} onChange={setBiometrics} />
        <YesNo label="Самозапрет охватывает онлайн-займы МФО?" value={hasSelfBan} onChange={setSelfBan} />
        <label className="min-w-0 sm:col-span-2">Сведения в базе ЦБ о мошеннических операциях
          <select className={field} value={fraudDatabase} onChange={(event) => {
            const value = event.target.value;
            setFraudDatabase(value === 'no' || value === 'suspected' || value === 'confirmed' ? value : 'unknown');
          }}>
            <option value="unknown">Не знаю</option><option value="no">Нет сведений</option>
            <option value="suspected">Есть подозрение</option><option value="confirmed">Запись подтверждена</option>
          </select>
        </label>
      </div>
      <section aria-live="polite" className="min-w-0 space-y-3 rounded-2xl border border-teal-900/10 bg-[#e8efea] p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Что покажет проверка</h2>
        {!result ? <p>Проверьте числа и дату погашения. Она не может быть позже даты проверки.</p> : <>
          <p>Дата проверки {applicationDate.split('-').reverse().join('.')}. {result.biometricsRequired ? 'Для этого кредитора ЕБС обязательна.' : 'Для этого кредитора ЕБС ещё не обязательна.'}</p>
          {result.blockers.length > 0 && <ul className="list-disc space-y-1 pl-5 text-amber-950">
            {result.blockers.map((code) => <li key={code}>{blockers[code]}</li>)}
          </ul>}
          {result.unknown.length > 0 && <ul className="list-disc space-y-1 pl-5">
            {result.unknown.map((code) => <li key={code}>{unanswered[code]}</li>)}
          </ul>}
          {result.nextExpensiveDate && <p>По сроку ожидания допустимо с {result.nextExpensiveDate.split('-').reverse().join('.')}.</p>}
          {!result.blockers.length && !result.unknown.length && <p>По указанным ответам препятствий по проверенным правилам не выявлено. Решение принимает кредитор.</p>}
          {result.blockers.includes('self_ban') && <p><a className={bodyLink} href="https://www.cbr.ru/ckki/self-prohibition_credit/">Как проверить или снять самозапрет</a>. Проверьте дату вступления снятия в силу.</p>}
          {(result.blockers.includes('fraud_database') || result.unknown.includes('fraud_database')) && <p><a className={bodyLink} href="https://www.cbr.ru/protection_rights/rassmotrenie-obrascheniy-potrebiteley-finansovykh-uslug/">Как обратиться в Банк России по 161-ФЗ</a>.</p>}
          {result.blockers.includes('biometrics') && <p><a className={bodyLink} href="https://ebs.ru/">Как зарегистрировать биометрию в ЕБС</a>.</p>}
          {canCompare && result.blockers.some((code) => code.startsWith('expensive_')) && <p>Сравните договоры с подтверждённой ПСК до {result.thresholdPct}% включительно. У банка можно уточнить ПСК кредитной карты или условия рефинансирования. Начните со <Link className={bodyLink} href="/zaimy/pod-0-procentov">сравнения условий акций 0%</Link> и проверьте, действуют ли они для вас.</p>}
        </>}
        <div className="pt-2">
          <button
            type="button"
            onClick={async () => {
              const daysDiff = settlement === 'date' && settlementDate
                ? Math.max(0, Math.min(30, Math.round((new Date(`${applicationDate}T00:00:00.000Z`).getTime() - new Date(`${settlementDate}T00:00:00.000Z`).getTime()) / 86_400_000)))
                : undefined;
              const activeNum = active !== '' && Number.isInteger(Number(active)) && Number(active) >= 0 && Number(active) <= 5
                ? Number(active)
                : undefined;
              const pskNum = psk !== '' && Number.isFinite(Number(psk)) && Number(psk) >= 0 && Number(psk) <= 365
                ? Number(psk)
                : undefined;
              const shareUrl = buildEligibilityShareUrl(window.location.origin, {
                regime: periodValueToRegime(period),
                pskPct: pskNum,
                activeExpensiveLoans: activeNum,
                daysSinceClose: daysDiff,
                hasEbs: hasBiometrics === undefined ? undefined : hasBiometrics ? 'yes' : 'no',
                hasSelfBan: hasSelfBan === undefined ? undefined : hasSelfBan ? 'yes' : 'no',
                fincertRisk: fraudDatabase === 'confirmed' ? 'yes' : fraudDatabase === 'no' ? 'no' : undefined,
              });
              try {
                await navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2500);
              } catch {
                setCopied(false);
              }
            }}
            className="inline-flex min-h-11 items-center rounded-lg border border-teal-800 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50"
          >
            {copied ? 'Ссылка скопирована (без ПДн)' : 'Скопировать ссылку на этот сценарий'}
          </button>
        </div>
      </section>
    </div>
  );
}
