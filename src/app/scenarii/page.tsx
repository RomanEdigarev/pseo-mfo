import { connection } from 'next/server';
import { GuideDirectory } from '@/components/pseo/guide-directory';
import { listPublishedPages } from '@/lib/pseo/load-page';
import { canonicalMetadata, clusterPaths } from '@/lib/pseo/urls';

const title = 'Инструкции по займам, кредитным картам и долгам';

export async function generateMetadata() {
  await connection();
  const pages = await listPublishedPages('scenario');
  return { title, ...canonicalMetadata(clusterPaths.scenario), ...(pages.length ? {} : { robots: { index: false } }) };
}

export default async function ScenariosPage() {
  await connection();
  return <GuideDirectory cluster="scenario" title={title} />;
}
