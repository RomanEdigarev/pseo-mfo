import { connection } from 'next/server';
import { getSiteContactEmail } from '@/lib/env';
import { canonicalMetadata, sitePaths } from '@/lib/pseo/urls';

export async function generateMetadata() {
  await connection();
  return {
    title: 'Контакты — Опора',
    description: 'Электронная почта редакции сервиса «Опора».',
    ...canonicalMetadata(sitePaths.contacts),
  };
}

export default async function ContactsPage() {
  await connection();
  const email = getSiteContactEmail();

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Контакты</h1>
      {email ? (
        <p className="mt-5 max-w-3xl leading-relaxed text-slate-700">
          По вопросам о работе сервиса и материалам сайта пишите на{' '}
          <a href={`mailto:${email}`} className="break-all font-medium text-teal-800 underline underline-offset-2">{email}</a>.
        </p>
      ) : (
        <p className="mt-5 text-slate-700">Контактная почта пока недоступна.</p>
      )}
    </main>
  );
}
