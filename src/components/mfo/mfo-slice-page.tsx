import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { MfoDirectoryCards } from '@/components/mfo/mfo-directory-list';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getMfoDirectoryStats, getMfoEntitiesForSlice } from '@/lib/mfo/directory-store';
import type { MfoSliceKey } from '@/lib/mfo/types';

export interface MfoSliceMeta {
  key: MfoSliceKey;
  path: string;
  chipLabel: string;
  h1: string;
  title: string;
  description: string;
  intro: string;
}

export const MFO_SLICES: Record<MfoSliceKey, MfoSliceMeta> = {
  mfk: {
    key: 'mfk',
    path: '/mfo/mfk',
    chipLabel: 'Действующие МФК',
    h1: 'Действующие МФК (реестр ЦБ РФ и обязательная биометрия ЕБС)',
    title: 'Действующие МФК в реестре ЦБ РФ 2026–2027 — список и правила ЕБС | Опора',
    description:
      'Список действующих микрофинансовых компаний (МФК) из Государственного реестра ЦБ РФ: проверка жалоб, реквизитов и обязательной идентификации через ЕБС.',
    intro:
      'Микрофинансовые компании (МФК) имеют право выдавать займы на более крупные суммы и привлекать инвестиции, но подчиняются усиленному надзору ЦБ РФ. С 1 марта 2026 года для онлайн-займов в МФК действует обязательная биометрия ЕБС.',
  },
  mkk: {
    key: 'mkk',
    path: '/mfo/mkk',
    chipLabel: 'Действующие МКК',
    h1: 'Действующие МКК (переход на ЕБС с 1 марта 2027 года)',
    title: 'Действующие МКК в реестре ЦБ РФ 2026–2027 — список, жалобы и ЕБС | Опора',
    description:
      'Справочник действующих микрокредитных компаний (МКК) из реестра Банка России: стаж на рынке, уровень жалоб ЦБ и график перехода на ЕБС с 1 марта 2027 года.',
    intro:
      'Микрокредитные компании (МКК) составляют большинство рынка МФО России. Обязательная идентификация через Единую биометрическую систему (ЕБС) при дистанционной выдаче займов в МКК вводится с 1 марта 2027 года.',
  },
  'bez-zhalob': {
    key: 'bez-zhalob',
    path: '/mfo/bez-zhalob',
    chipLabel: 'МФО без жалоб ЦБ',
    h1: 'МФО с минимальным уровнем жалоб в ЦБ РФ',
    title: 'МФО без жалоб в ЦБ РФ — вне антирэнкинга и зелёная зона надёжности | Опора',
    description:
      'Действующие МФК и МКК из реестра ЦБ РФ с минимальным уровнем обоснованных жалоб: компании вне антирэнкинга Банка России и в зелёной зоне (≤ 1,0 на 100 тыс. договоров).',
    intro:
      'В этот срез входят действующие МФО, которые либо отсутствуют в опубликованном антирэнкинге жалоб Банка России, либо имеют показатель не выше 1,0 обоснованной жалобы на 100 тыс. договоров (зелёная зона).',
  },
  's-ebs': {
    key: 's-ebs',
    path: '/mfo/s-ebs',
    chipLabel: 'МФО с обязательной ЕБС',
    h1: 'МФО с обязательной идентификацией через ЕБС',
    title: 'МФО с обязательной биометрией ЕБС 2026–2027 — список по реестру ЦБ | Опора',
    description:
      'Действующие микрофинансовые организации из реестра ЦБ РФ, для которых обязательная идентификация через ЕБС при дистанционной выдаче займов уже действует.',
    intro:
      'По ФЗ № 545-ФЗ дистанционная выдача займов с обязательной идентификацией через Единую биометрическую систему (ЕБС) уже действует для всех МФК (с 1 марта 2026 года) и распространяется на МКК с 1 марта 2027 года.',
  },
};

export function MfoSliceNav({ active }: { active?: MfoSliceKey }) {
  return (
    <nav aria-label="Срезы реестра МФО" className="mt-4 flex flex-wrap gap-2">
      <Link
        href="/mfo"
        aria-current={!active ? 'page' : undefined}
        className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition ${
          !active
            ? 'border-teal-800 bg-teal-800 text-white'
            : 'border-teal-800/20 bg-white text-teal-950 hover:border-teal-700'
        }`}
      >
        Весь справочник
      </Link>
      {Object.values(MFO_SLICES).map((slice) => {
        const isCurrent = active === slice.key;
        return (
          <Link
            key={slice.key}
            href={slice.path}
            aria-current={isCurrent ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition ${
              isCurrent
                ? 'border-teal-800 bg-teal-800 text-white'
                : 'border-teal-800/20 bg-white text-teal-950 hover:border-teal-700'
            }`}
          >
            {slice.chipLabel}
          </Link>
        );
      })}
    </nav>
  );
}

export function MfoSlicePageView({ sliceKey }: { sliceKey: MfoSliceKey }) {
  const meta = MFO_SLICES[sliceKey];
  const entities = getMfoEntitiesForSlice(sliceKey);
  const stats = getMfoDirectoryStats();

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Реестр МФО', path: '/mfo' },
          { name: meta.chipLabel, path: meta.path },
        ]}
      />

      <Link
        href="/mfo"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-teal-800 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> Вернуться в общий реестр МФО
      </Link>

      <header className="mt-3 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          {meta.h1}
        </h1>
        <p className="mt-3 leading-relaxed text-slate-700">{meta.intro}</p>
        <p className="mt-2 text-xs text-slate-500">
          В срезе показано {entities.length} проверенных организаций · Сверено с реестром ЦБ РФ:{' '}
          {stats.lastVerifiedAt}
        </p>
      </header>

      <MfoSliceNav active={sliceKey} />
      <MfoDirectoryCards entities={entities} />
      <ProvenanceBadge verifiedAt={stats.lastVerifiedAt} className="mt-8 max-w-3xl" />
    </main>
  );
}
