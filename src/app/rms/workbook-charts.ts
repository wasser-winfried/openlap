import type { Workbook, Worksheet } from 'exceljs';
import JSZip from 'jszip';

export interface Chart {
  title: string;
  series: {label: string, range: string, values: number[]}[];
  format?: string;
}

export function sheetRef(sheet: Worksheet) {
  return `'${sheet.name.replace(/'/g, "''")}'!`;
}

const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006';
const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const types = 'application/vnd.openxmlformats-officedocument';

function xml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function lineChart(chart: Chart) {
  const format = chart.format || '0';
  const series = chart.series.map(({label, range, values}, i) => {
    const points = values.map((v, n) => Number.isFinite(v) ? `<c:pt idx="${n}"><c:v>${v}</c:v></c:pt>` : '').join('');
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${xml(label)}</c:v></c:tx>
      <c:marker><c:symbol val="circle"/><c:size val="4"/></c:marker>
      <c:val><c:numRef><c:f>${xml(range)}</c:f><c:numCache><c:formatCode>${format}</c:formatCode>
      <c:ptCount val="${values.length}"/>${points}</c:numCache></c:numRef></c:val></c:ser>`;
  }).join('');
  return `<c:chartSpace xmlns:c="${drawing}/chart" xmlns:a="${drawing}/main"><c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${xml(chart.title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>
    <c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/>${series}<c:axId val="1"/><c:axId val="2"/></c:lineChart>
    <c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/>
      <c:crossAx val="2"/><c:crosses val="autoZero"/></c:catAx>
    <c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/>
      <c:majorGridlines/><c:numFmt formatCode="${format}" sourceLinked="0"/><c:crossAx val="1"/>
      <c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx></c:plotArea>
    <c:legend><c:legendPos val="r"/></c:legend><c:plotVisOnly val="0"/></c:chart></c:chartSpace>`;
}

// ExcelJS does not write chart parts. Attach a drawing to a dedicated, otherwise empty sheet.
export async function writeWorkbook(book: Workbook, name: string, charts: Chart[]) {
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (!charts.length) {
    return new Blob([await book.xlsx.writeBuffer()], {type: mime});
  }
  const sheet = book.addWorksheet(name, {pageSetup: {orientation: 'landscape', horizontalCentered: true}});
  let anchors = '';
  let links = '';
  let overrides = `<Override PartName="/xl/drawings/drawing1.xml" ContentType="${types}.drawing+xml"/>`;
  charts.forEach((_, i) => {
    const id = i + 1;
    const row = i * 22;
    if (row) {
      sheet.getRow(row).addPageBreak();
    }
    anchors += `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff>
      <xdr:row>${row + 1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="7620000" cy="3619500"/>
      <xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${id}"/>
      <xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="${drawing}/chart"><c:chart xmlns:c="${drawing}/chart" r:id="rId${id}"/>
      </a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
    links += `<Relationship Id="rId${id}" Type="${office}/chart" Target="../charts/chart${id}.xml"/>`;
    overrides += `<Override PartName="/xl/charts/chart${id}.xml" ContentType="${types}.drawingml.chart+xml"/>`;
  });
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  const path = `sheet${sheet.id}.xml`;
  const source = await zip.file(`xl/worksheets/${path}`).async('string');
  zip.file(`xl/worksheets/${path}`, source.replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>'));
  zip.file(`xl/worksheets/_rels/${path}.rels`, `<Relationships xmlns="${relationships}">
    <Relationship Id="rId1" Type="${office}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
  zip.file('xl/drawings/drawing1.xml', `<xdr:wsDr xmlns:xdr="${drawing}/spreadsheetDrawing"
    xmlns:a="${drawing}/main" xmlns:r="${office}">${anchors}</xdr:wsDr>`);
  zip.file('xl/drawings/_rels/drawing1.xml.rels', `<Relationships xmlns="${relationships}">${links}</Relationships>`);
  charts.forEach((chart, i) => zip.file(`xl/charts/chart${i + 1}.xml`, lineChart(chart)));
  const content = await zip.file('[Content_Types].xml').async('string');
  zip.file('[Content_Types].xml', content.replace('</Types>', overrides + '</Types>'));
  return zip.generateAsync({type: 'blob', compression: 'DEFLATE', mimeType: mime});
}
