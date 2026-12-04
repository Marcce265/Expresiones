import { strToU8, zipSync } from 'fflate';

type Cell = string | number | null;
const documentNamespace =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationships =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNamespace = 'http://schemas.openxmlformats.org/package/2006';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const money = new Set([2, 3]);

function xml(value: string) {
  return (
    value
      .toWellFormed()
      // XML 1.0 permits only tab, line feed and carriage return in this range.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu, '')
      .replace(/&/gu, '&amp;')
      .replace(/</gu, '&lt;')
      .replace(/>/gu, '&gt;')
      .replace(/"/gu, '&quot;')
      .replace(/_x(?=[\da-f]{4}_)/giu, '_x005F_x')
  );
}

export function writeSpreadsheet(
  sheetName: string,
  rows: readonly (readonly Cell[])[],
) {
  const sheet = rows
    .map((row, index) => {
      const cells = row
        .map((value, column) => {
          if (value === null) return '';
          const ref = String.fromCharCode(65 + column) + (index + 1);
          if (typeof value === 'number')
            return (
              '<c r="' +
              ref +
              '" s="' +
              (money.has(column) ? 2 : 0) +
              '"><v>' +
              value +
              '</v></c>'
            );
          return (
            '<c r="' +
            ref +
            '" t="inlineStr" s="' +
            (index === 3 || value === 'Total' ? 1 : 0) +
            '"><is><t xml:space="preserve">' +
            xml(value) +
            '</t></is></c>'
          );
        })
        .join('');
      return '<row r="' + (index + 1) + '">' + cells + '</row>';
    })
    .join('');
  const files = {
    '[Content_Types].xml': `<Types xmlns="${packageNamespace}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNamespace}/relationships"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${documentNamespace}" xmlns:r="${relationships}"><sheets><sheet name="${xml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNamespace}/relationships"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relationships}/styles" Target="styles.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${documentNamespace}"><cols><col min="1" max="1" width="53" customWidth="1"/><col min="2" max="2" width="27" customWidth="1"/><col min="3" max="4" width="21" customWidth="1"/></cols><sheetData>${sheet}</sheetData></worksheet>`,
    'xl/styles.xml': `<styleSheet xmlns="${documentNamespace}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, content]) => [
        path,
        strToU8(declaration + content),
      ]),
    ),
    { level: 3 },
  );
}
