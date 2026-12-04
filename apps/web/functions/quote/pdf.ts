import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  StandardFonts,
  rgb,
  type PDFFont,
} from 'pdf-lib';
import type { quotePdfData } from '../../src/lib/domain/quote';

const margin = 38;
const width = 595.28;
const height = 841.89;
const pink = rgb(0.63, 0.16, 0.3);
const ink = rgb(0.12, 0.1, 0.11);
const columns = [205, 69, 54, 101, 90];

function wrap(value: string, font: PDFFont, available: number, size: number) {
  const lines: string[] = [];
  const supported = font.getCharacterSet();
  const visible = (text: string) =>
    Array.from(text, (character) =>
      supported.includes(character.codePointAt(0)!) ? character : '□',
    )
      .join('')
      .replaceAll('□', '?');
  for (const paragraph of value.split(/\r?\n/u)) {
    let current = '';
    for (const word of paragraph.split(/\s+/u)) {
      const next = current ? current + ' ' + word : word;
      if (font.widthOfTextAtSize(visible(next), size) <= available) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      current = '';
      for (const character of word) {
        if (
          font.widthOfTextAtSize(visible(current + character), size) > available
        ) {
          lines.push(current);
          current = '';
        }
        current += character;
      }
    }
    lines.push(current);
  }
  return lines.map((text) => ({ text, visible: visible(text) }));
}

export async function writePdf(data: ReturnType<typeof quotePdfData>) {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(data.heading);
  pdf.setCreator('Expresiones');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([width, height]);
  let y = 0;
  let pages = 1;

  function text(
    value: string,
    x: number,
    position: number,
    size: number,
    font = regular,
    color = ink,
  ) {
    const rendered = wrap(value, font, Infinity, size)[0]!;
    if (rendered.text !== rendered.visible)
      page.pushOperators(
        PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
          PDFName.of('Span'),
          '<< /ActualText ' + PDFHexString.fromText(rendered.text) + ' >>',
        ]),
      );
    if (rendered.visible)
      page.drawText(rendered.visible, { x, y: position, size, font, color });
    if (rendered.text !== rendered.visible)
      page.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
  }

  function header() {
    text('EXPRESIONES', margin, height - 45, 12, bold, pink);
    text(data.heading, margin, height - 73, 19, bold);
    text(data.subtitle, margin, height - 93, 9);
    text(String(pages), width - margin - 8, 28, 9);
    y = height - 120;
  }

  function cells(
    values: readonly string[],
    widths: readonly number[],
    heading = false,
  ) {
    const font = heading ? bold : regular;
    const size = heading ? 9 : 10;
    const formatted = values.map((value, index) =>
      wrap(value, font, widths[index]! - 12, size),
    );
    const lineCount = Math.max(...formatted.map((col) => col.length));
    let start = 0;
    while (start < lineCount) {
      if (y < 68) {
        page = pdf.addPage([width, height]);
        pages++;
        header();
      }
      const count = Math.min(lineCount - start, Math.floor((y - 52) / 13));
      if (heading)
        page.drawRectangle({
          x: margin,
          y: y - count * 13 - 5,
          width: width - margin * 2,
          height: count * 13 + 8,
          color: rgb(0.99, 0.94, 0.96),
        });
      let x = margin;
      formatted.forEach((col, index) => {
        col
          .slice(start, start + count)
          .forEach((line, i) =>
            text(line.text, x + 5, y - 10 - i * 13, size, font),
          );
        x += widths[index]!;
      });
      y -= count * 13 + 9;
      page.drawLine({
        start: { x: margin, y: y + 3 },
        end: { x: width - margin, y: y + 3 },
        color: rgb(0.91, 0.87, 0.88),
        thickness: 0.5,
      });
      start += count;
    }
  }

  header();
  cells(data.headers, columns, true);
  for (const row of data.rows) cells(row, columns, row[0] === 'Total');
  y -= 18;
  cells([data.coordinationTitle], [width - margin * 2], true);
  for (const details of data.details)
    cells(details, [152, width - margin * 2 - 152]);
  return pdf.save();
}
