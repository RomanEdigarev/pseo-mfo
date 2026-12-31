import type { Metadata } from 'next';
import { MFO_SLICES, MfoSlicePageView } from '@/components/mfo/mfo-slice-page';
import { getSiteOrigin } from '@/lib/env';

export const revalidate = 86400;

export function generateMetadata(): Metadata {
  const meta = MFO_SLICES['bez-zhalob'];
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: `${getSiteOrigin()}${meta.path}` },
    robots: { index: true, follow: true },
  };
}

export default function MfoNoComplaintsSlicePage() {
  return <MfoSlicePageView sliceKey="bez-zhalob" />;
}
