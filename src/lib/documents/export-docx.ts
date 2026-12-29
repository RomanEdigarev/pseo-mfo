import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { DocumentAst } from './types';

// ГОСТ Р 7.0.97-2016: A4 (210x297 mm), left 3 cm, right 1.5 cm, top/bottom 2 cm
const A4_WIDTH_TWIPS = 11_906;
const A4_HEIGHT_TWIPS = 16_838;
const MARGIN_LEFT_TWIPS = 1_701; // 3.0 cm
const MARGIN_RIGHT_TWIPS = 850; // 1.5 cm
const MARGIN_TOP_TWIPS = 1_134; // 2.0 cm
const MARGIN_BOTTOM_TWIPS = 1_134; // 2.0 cm
const HEADER_LEFT_INDENT_TWIPS = 4_252; // ~7.5 cm (right-column header block)
const FIRST_LINE_INDENT_TWIPS = 709; // 1.25 cm
const FONT_FAMILY = 'Times New Roman';
const BODY_FONT_SIZE_HALF_PT = 24; // 12 pt
const TITLE_FONT_SIZE_HALF_PT = 28; // 14 pt
const LINE_SPACING_TWIPS = 276; // 1.15x

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

export function buildDocxDocument(ast: DocumentAst): Document {
  const page1Children: Array<Paragraph | Table> = [];

  // Right-aligned header block («Кому / От кого»)
  for (const line of ast.headerRightLines) {
    page1Children.push(
      new Paragraph({
        indent: { left: HEADER_LEFT_INDENT_TWIPS },
        spacing: { after: 60, line: LINE_SPACING_TWIPS },
        children: [
          new TextRun({
            text: line,
            font: FONT_FAMILY,
            size: BODY_FONT_SIZE_HALF_PT,
          }),
        ],
      }),
    );
  }

  // Centered Title
  page1Children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 320, after: ast.subtitle ? 80 : 200 },
      children: [
        new TextRun({
          text: ast.title,
          bold: true,
          font: FONT_FAMILY,
          size: TITLE_FONT_SIZE_HALF_PT,
        }),
      ],
    }),
  );

  if (ast.subtitle) {
    page1Children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 220, line: LINE_SPACING_TWIPS },
        children: [
          new TextRun({
            text: ast.subtitle,
            font: FONT_FAMILY,
            size: BODY_FONT_SIZE_HALF_PT,
          }),
        ],
      }),
    );
  }

  // Main paragraphs with standard 1.25 cm first-line indent
  for (const text of ast.paragraphs) {
    page1Children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { firstLine: FIRST_LINE_INDENT_TWIPS },
        spacing: { after: 140, line: LINE_SPACING_TWIPS },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: BODY_FONT_SIZE_HALF_PT,
          }),
        ],
      }),
    );
  }

  // Numbered request section ("ПРОШУ:")
  if (ast.numberedItems.length > 0) {
    page1Children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 160, after: 140 },
        children: [
          new TextRun({
            text: 'ПРОШУ:',
            bold: true,
            font: FONT_FAMILY,
            size: BODY_FONT_SIZE_HALF_PT,
          }),
        ],
      }),
    );

    ast.numberedItems.forEach((item, index) => {
      page1Children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { firstLine: FIRST_LINE_INDENT_TWIPS },
          spacing: { after: 100, line: LINE_SPACING_TWIPS },
          children: [
            new TextRun({
              text: `${index + 1}. ${item}`,
              font: FONT_FAMILY,
              size: BODY_FONT_SIZE_HALF_PT,
            }),
          ],
        }),
      );
    });
  }

  // Attachments
  if (ast.attachments.length > 0) {
    page1Children.push(
      new Paragraph({
        spacing: { before: 200, after: 100 },
        children: [
          new TextRun({
            text: 'Приложения:',
            bold: true,
            font: FONT_FAMILY,
            size: BODY_FONT_SIZE_HALF_PT,
          }),
        ],
      }),
    );

    ast.attachments.forEach((att, index) => {
      page1Children.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { after: 80, line: LINE_SPACING_TWIPS },
          children: [
            new TextRun({
              text: `${index + 1}. ${att}`,
              font: FONT_FAMILY,
              size: BODY_FONT_SIZE_HALF_PT,
            }),
          ],
        }),
      );
    });
  }

  // Date & signature footer row
  page1Children.push(
    new Paragraph({
      spacing: { before: 280, after: 0 },
      children: [],
    }),
  );

  page1Children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 42, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: ast.footerDateLine,
                      font: FONT_FAMILY,
                      size: BODY_FONT_SIZE_HALF_PT,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 58, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: ast.signatureLine,
                      font: FONT_FAMILY,
                      size: BODY_FONT_SIZE_HALF_PT,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // Page 2: Filing checklist (separate page)
  const page2Children: Paragraph[] = [
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: 'ПАМЯТКА: КАК ПОДАТЬ ДОКУМЕНТ',
          bold: true,
          font: FONT_FAMILY,
          size: TITLE_FONT_SIZE_HALF_PT,
        }),
      ],
    }),
  ];

  if (ast.warnings.length > 0) {
    for (const warning of ast.warnings) {
      page2Children.push(
        new Paragraph({
          spacing: { after: 120, line: LINE_SPACING_TWIPS },
          children: [
            new TextRun({
              text: `Важно: ${warning}`,
              bold: true,
              font: FONT_FAMILY,
              size: 22,
            }),
          ],
        }),
      );
    }
  }

  ast.filingChecklist.forEach((step, idx) => {
    page2Children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        spacing: { after: 120, line: LINE_SPACING_TWIPS },
        children: [
          new TextRun({
            text: `${idx + 1}. ${step}`,
            font: FONT_FAMILY,
            size: BODY_FONT_SIZE_HALF_PT,
          }),
        ],
      }),
    );
  });

  page2Children.push(
    new Paragraph({
      spacing: { before: 240, line: LINE_SPACING_TWIPS },
      children: [
        new TextRun({
          text: 'Примечание: документ сформирован локально в браузере (opora-dolg.ru) и носит справочный характер. Перед отправкой проверьте все даты, суммы, адреса и реквизиты. Удалите этот лист-памятку перед печатью или подачей официального экземпляра.',
          italics: true,
          font: FONT_FAMILY,
          size: 20,
        }),
      ],
    }),
  );

  return new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_TWIPS,
              height: A4_HEIGHT_TWIPS,
            },
            margin: {
              top: MARGIN_TOP_TWIPS,
              right: MARGIN_RIGHT_TWIPS,
              bottom: MARGIN_BOTTOM_TWIPS,
              left: MARGIN_LEFT_TWIPS,
            },
          },
        },
        children: [...page1Children, ...page2Children],
      },
    ],
  });
}

export async function buildDocxBuffer(ast: DocumentAst): Promise<Uint8Array> {
  const doc = buildDocxDocument(ast);
  const buffer = await Packer.toBuffer(doc);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

export async function downloadDocumentAsDocx(ast: DocumentAst, filename: string): Promise<void> {
  const doc = buildDocxDocument(ast);
  const blob = await Packer.toBlob(doc);
  const safeName = filename.endsWith('.docx') ? filename : `${filename}.docx`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
