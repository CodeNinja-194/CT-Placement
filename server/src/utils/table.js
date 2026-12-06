const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

const get = (obj, path) => String(path).split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

function fmt(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v)) return v.map(fmt).join(', ');
  if (typeof v === 'object') return v.name || v.code || v.fullName || v.rollNumber || v.title || JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
  return v;
}

const toMatrix = (columns, rows) => rows.map((r) => columns.map((c) => fmt(get(r, c.key))));

async function sendTable(res, { title = 'Export', columns, rows, format = 'xlsx', college }) {
  const safe = title.replace(/[^\w-]+/g, '_');
  const matrix = toMatrix(columns, rows);
  if (format === 'csv') {
    const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [columns.map((c) => esc(c.title)).join(','), ...matrix.map((r) => r.map(esc).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}.csv"`);
    return res.send('﻿' + csv);
  }
  if (format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}.pdf"`);
    const doc = new PDFDocument({ size: 'A4', layout: columns.length > 6 ? 'landscape' : 'portrait', margin: 30 });
    doc.pipe(res);
    if (college) doc.fontSize(10).fillColor('#666').text(college);
    doc.fontSize(15).fillColor('#000').text(title).moveDown(0.3);
    doc.fontSize(8).fillColor('#666').text(`Generated ${new Date().toLocaleString('en-IN')} · ${rows.length} rows`).moveDown(0.6);
    const width = doc.page.width - 60;
    const colW = width / columns.length;
    const drawRow = (vals, bold) => {
      const y = doc.y;
      const h = Math.max(...vals.map((v) => doc.heightOfString(String(v), { width: colW - 4 }))) + 4;
      if (y + h > doc.page.height - 40) { doc.addPage(); return drawRow(vals, bold); }
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5).fillColor('#000');
      vals.forEach((v, i) => doc.text(String(v), 30 + i * colW + 2, y + 2, { width: colW - 4 }));
      doc.moveTo(30, y + h).lineTo(30 + width, y + h).strokeColor('#ddd').stroke();
      doc.y = y + h; doc.x = 30;
    };
    drawRow(columns.map((c) => c.title), true);
    matrix.forEach((r) => drawRow(r));
    doc.end();
    return;
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 30));
  ws.columns = columns.map((c) => ({ header: c.title, key: c.key, width: Math.min(40, Math.max(12, c.title.length + 4)) }));
  matrix.forEach((r) => ws.addRow(r));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${safe}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}

// Reads the first sheet of an uploaded xlsx/csv into objects keyed by header text
async function readSheet(filePath) {
  const wb = new ExcelJS.Workbook();
  if (filePath.endsWith('.csv')) await wb.csv.readFile(filePath); else await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  const headers = [];
  ws.getRow(1).eachCell((cell, i) => { headers[i] = String(cell.value ?? '').trim(); });
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const o = {};
    row.eachCell({ includeEmpty: false }, (cell, i) => {
      let v = cell.value;
      if (v && typeof v === 'object' && 'text' in v) v = v.text;
      if (v && typeof v === 'object' && 'result' in v) v = v.result;
      if (headers[i]) o[headers[i]] = v;
    });
    if (Object.keys(o).length) rows.push({ __row: n, ...o });
  });
  return rows;
}

async function templateSheet(res, title, headers, example) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Template');
  ws.addRow(headers);
  if (example) ws.addRow(example);
  ws.getRow(1).font = { bold: true };
  headers.forEach((h, i) => { ws.getColumn(i + 1).width = Math.max(14, h.length + 4); });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${title}_template.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}

module.exports = { get, fmt, sendTable, readSheet, templateSheet };
