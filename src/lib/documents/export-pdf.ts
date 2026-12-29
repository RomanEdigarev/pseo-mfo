import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { DocumentAst } from './types';

// ГОСТ Р 7.0.97-2016: A4, left 3 cm (85.04 pt), right 1.5 cm (42.52 pt), top/bottom 2 cm (56.69 pt)
const PAGE_MARGINS: [number, number, number, number] = [85.04, 56.69, 42.52, 56.69];
const FIRST_LINE_INDENT_PT = 35.43; // 1.25 cm

export function buildPdfDocDefinition(ast: DocumentAst): TDocumentDefinitions {
  const content: Content[] = [];

  // Right-side header block («Кому / От кого»)
  content.push({
    columns: [
      { width: '44%', text: '' },
      {
        width: '56%',
        stack: ast.headerRightLines.map((line) => ({
          text: line,
          margin: [0, 0, 0, 3],
        })),
      },
    ],
    margin: [0, 0, 0, 20],
  });

  // Centered Title & Subtitle
  content.push({
    text: ast.title,
    style: 'title',
    alignment: 'center',
    margin: [0, 4, 0, ast.subtitle ? 4 : 14],
  });

  if (ast.subtitle) {
    content.push({
      text: ast.subtitle,
      alignment: 'center',
      margin: [0, 0, 0, 14],
    });
  }

  // Body paragraphs
  for (const paragraph of ast.paragraphs) {
    content.push({
      text: paragraph,
      alignment: 'justify',
      leadingIndent: FIRST_LINE_INDENT_PT,
      margin: [0, 0, 0, 8],
    });
  }

  // Numbered request block
  if (ast.numberedItems.length > 0) {
    content.push({
      text: 'ПРОШУ:',
      bold: true,
      alignment: 'center',
      margin: [0, 8, 0, 8],
    });

    ast.numberedItems.forEach((item, index) => {
      content.push({
        text: `${index + 1}. ${item}`,
        alignment: 'justify',
        leadingIndent: FIRST_LINE_INDENT_PT,
        margin: [0, 0, 0, 6],
      });
    });
  }

  // Attachments
  if (ast.attachments.length > 0) {
    content.push({
      text: 'Приложения:',
      bold: true,
      margin: [0, 12, 0, 6],
    });

    ast.attachments.forEach((att, index) => {
      content.push({
        text: `${index + 1}. ${att}`,
        margin: [14, 0, 0, 4],
      });
    });
  }

  // Footer date & signature
  content.push({
    columns: [
      { width: '42%', text: ast.footerDateLine, alignment: 'left' },
      { width: '58%', text: ast.signatureLine, alignment: 'right' },
    ],
    margin: [0, 22, 0, 0],
  });

  // Page 2: Filing checklist
  content.push({
    text: 'ПАМЯТКА: КАК ПОДАТЬ ДОКУМЕНТ',
    style: 'title',
    alignment: 'center',
    pageBreak: 'before',
    margin: [0, 0, 0, 14],
  });

  if (ast.warnings.length > 0) {
    for (const warning of ast.warnings) {
      content.push({
        text: `Важно: ${warning}`,
        bold: true,
        fontSize: 10.5,
        margin: [0, 0, 0, 8],
      });
    }
  }

  ast.filingChecklist.forEach((step, index) => {
    content.push({
      text: `${index + 1}. ${step}`,
      alignment: 'justify',
      margin: [0, 0, 0, 8],
    });
  });

  content.push({
    text: 'Примечание: документ сформирован локально в браузере (opora-dolg.ru) и носит справочный характер. Перед отправкой проверьте все даты, суммы, адреса и реквизиты. Не прилагайте этот лист-памятку к официальному экземпляру документа.',
    italics: true,
    fontSize: 9.5,
    color: '#475569',
    margin: [0, 16, 0, 0],
  });

  return {
    pageSize: 'A4',
    pageMargins: PAGE_MARGINS,
    defaultStyle: {
      font: 'Roboto',
      fontSize: 11,
      lineHeight: 1.25,
      color: '#0f172a',
    },
    styles: {
      title: {
        fontSize: 13,
        bold: true,
      },
    },
    content,
  };
}

interface PdfMakeRuntime {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  vfs?: Record<string, string>;
  createPdf: (definition: TDocumentDefinitions) => {
    download: (filename?: string) => Promise<void> | void;
    getBlob?: () => Promise<Blob>;
  };
}

let vfsInitialized = false;

async function getPdfMakeRuntime(): Promise<PdfMakeRuntime> {
  const [pdfMakeMod, vfsFontsMod] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);

  const pdfMake = ((pdfMakeMod as { default?: PdfMakeRuntime }).default ??
    pdfMakeMod) as unknown as PdfMakeRuntime;

  if (!vfsInitialized) {
    const rawVfs = (vfsFontsMod as { default?: unknown }).default ?? vfsFontsMod;
    const vfsDict =
      rawVfs &&
      typeof rawVfs === 'object' &&
      'pdfMake' in rawVfs &&
      (rawVfs as { pdfMake?: { vfs?: Record<string, string> } }).pdfMake?.vfs
        ? (rawVfs as { pdfMake: { vfs: Record<string, string> } }).pdfMake.vfs
        : (rawVfs as Record<string, string>);

    if (typeof pdfMake.addVirtualFileSystem === 'function') {
      pdfMake.addVirtualFileSystem(vfsDict);
    } else {
      pdfMake.vfs = vfsDict;
    }
    vfsInitialized = true;
  }

  return pdfMake;
}

export async function downloadDocumentAsPdf(ast: DocumentAst, filename: string): Promise<void> {
  const pdfMake = await getPdfMakeRuntime();
  const definition = buildPdfDocDefinition(ast);
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  await pdfMake.createPdf(definition).download(safeName);
}
