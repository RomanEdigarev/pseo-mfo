import type { DocumentBuilderSlug } from '@/lib/pseo/urls';

export interface DocumentAst {
  headerRightLines: string[];
  title: string;
  subtitle?: string;
  paragraphs: string[];
  numberedItems: string[];
  attachments: string[];
  footerDateLine: string;
  signatureLine: string;
  filingChecklist: string[];
  metaVariant: string | null;
  warnings: string[];
}

export interface DocumentFaqItem {
  question: string;
  answer: string;
}

export interface DocumentRelatedLink {
  href: string;
  label: string;
}

export interface DocumentTemplateMeta {
  slug: DocumentBuilderSlug;
  shortTitle: string;
  seoTitle: string;
  seoDescription: string;
  h1: string;
  shortLead: string;
  summary15s: string;
  lawBadges: readonly string[];
  fileNamePrefix: string;
  faq: readonly DocumentFaqItem[];
  relatedUrls: readonly DocumentRelatedLink[];
}

export function formatRuDateInput(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate.trim() || '«___» __________ 202_ г.';
  return `${match[3]}.${match[2]}.${match[1]} г.`;
}

export function formatRubAmount(amount: number): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('ru-RU').format(safe)} руб.`;
}

export function orPlaceholder(value: string | undefined, placeholder: string): string {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : placeholder;
}

export function documentAstToPlainText(ast: DocumentAst): string {
  const lines: string[] = [];

  for (const line of ast.headerRightLines) {
    lines.push(line);
  }
  lines.push('');
  lines.push(ast.title);
  if (ast.subtitle) {
    lines.push(ast.subtitle);
  }
  lines.push('');

  for (const paragraph of ast.paragraphs) {
    lines.push(paragraph);
    lines.push('');
  }

  if (ast.numberedItems.length > 0) {
    lines.push('ПРОШУ:');
    ast.numberedItems.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item}`);
    });
    lines.push('');
  }

  if (ast.attachments.length > 0) {
    lines.push('Приложения:');
    ast.attachments.forEach((att, idx) => {
      lines.push(`${idx + 1}. ${att}`);
    });
    lines.push('');
  }

  lines.push(`${ast.footerDateLine}          ${ast.signatureLine}`);

  return lines.join('\n');
}
