import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import { getPublishedNewsBySlug } from '@/lib/news/store';
import { NEWS_CATEGORY_META } from '@/lib/news/types';
import { clampText, formatRuDate } from '@/lib/news/utils';

export const runtime = 'nodejs';
export const alt = 'Новость информационного сервиса Опора';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

let cachedRegularFont: ArrayBuffer | null = null;
let cachedMediumFont: ArrayBuffer | null = null;

function loadLocalFont(filename: string): ArrayBuffer {
  const fullPath = path.join(process.cwd(), 'public', 'fonts', filename);
  const buf = readFileSync(fullPath);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function getFonts(): { regular: ArrayBuffer; medium: ArrayBuffer } {
  if (!cachedRegularFont) {
    cachedRegularFont = loadLocalFont('Roboto-Regular.ttf');
  }
  if (!cachedMediumFont) {
    cachedMediumFont = loadLocalFont('Roboto-Medium.ttf');
  }
  return { regular: cachedRegularFont, medium: cachedMediumFont };
}

export default async function NewsOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getPublishedNewsBySlug(slug);
  const fonts = getFonts();

  const categoryMeta = article
    ? NEWS_CATEGORY_META[article.category]
    : NEWS_CATEGORY_META.mfo;
  const headline = clampText(
    article?.h1 ?? 'Новости рынка займов, МФО и законов о долгах',
    115,
  );
  const sourceLabel = article?.sourceLabel ?? 'Официальные источники';
  const dateLabel = article ? formatRuDate(article.publishedAt) : '';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#f7f8f5',
          padding: '56px 64px',
          fontFamily: 'Roboto',
          color: '#0f172a',
          borderTop: `14px solid ${categoryMeta.accentHex}`,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              fontSize: 32,
              fontWeight: 500,
              color: '#0f172a',
            }}
          >
            <span>опора.</span>
            <span style={{ fontSize: 22, color: '#64748b', fontWeight: 400 }}>
              Новости рынка займов
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              borderRadius: '999px',
              backgroundColor: categoryMeta.accentHex,
              color: '#ffffff',
              padding: '10px 24px',
              fontSize: 22,
              fontWeight: 500,
            }}
          >
            {categoryMeta.shortName}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
            marginTop: '24px',
            marginBottom: '24px',
          }}
        >
          <div
            style={{
              fontSize: headline.length > 85 ? 44 : 52,
              fontWeight: 500,
              lineHeight: 1.2,
              color: '#0f172a',
            }}
          >
            {headline}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid #e2e8f0',
            paddingTop: '24px',
            fontSize: 24,
            color: '#475569',
          }}
        >
          <span>Источник: {sourceLabel}</span>
          <span>{dateLabel}</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Roboto', data: fonts.regular, weight: 400, style: 'normal' },
        { name: 'Roboto', data: fonts.medium, weight: 500, style: 'normal' },
      ],
    },
  );
}
