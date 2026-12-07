import { connection } from 'next/server';
import { GuideDirectory } from '@/components/pseo/guide-directory';
import { canonicalMetadata, clusterPaths } from '@/lib/pseo/urls';

const title = 'Финансовые калькуляторы и инструменты';

export async function generateMetadata() {
  await connection();
  return { title, ...canonicalMetadata(clusterPaths.calculator) };
}

export default async function CalculatorsPage() {
  await connection();
  return <GuideDirectory cluster="calculator" title={title} />;
}
