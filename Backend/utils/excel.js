/**
 * Shared Excel helpers: one styled sheet, sent as a download
 */
const ExcelJS = require('exceljs');

const GOOD = ['Active', 'Present', 'Approved', 'approved', 'Completed', 'completed'];
const BAD = ['Inactive', 'Absent', 'Rejected', 'rejected'];

const buildWorkbook = (sheetName, columns, rows, { statusKey } = {}) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Employee Hub';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns;
  rows.forEach((row) => sheet.addRow(row));

  // Header: bold white text on navy
  const header = sheet.getRow(1);
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12263F' } };
    cell.alignment = { vertical: 'middle' };
  });

  // Colour a status column green / orange
  if (statusKey && columns.some((c) => c.key === statusKey)) {
    sheet.getColumn(statusKey).eachCell((cell, rowNumber) => {
      if (rowNumber === 1) return;
      if (GOOD.includes(cell.value)) cell.font = { bold: true, color: { argb: 'FF0F6E56' } };
      else if (BAD.includes(cell.value)) cell.font = { bold: true, color: { argb: 'FF993C1D' } };
      else cell.font = { bold: true, color: { argb: 'FF854F0B' } };
    });
  }

  const lastCol = sheet.getColumn(columns.length).letter;
  sheet.autoFilter = { from: 'A1', to: `${lastCol}1` };
  return workbook;
};

const sendWorkbook = async (res, workbook, baseName) => {
  const date = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${baseName}-${date}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
};

module.exports = { buildWorkbook, sendWorkbook };
