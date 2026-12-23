/**
 * PDF helpers (pdfkit): payslips, relieving / experience letters, simple table reports
 */
const PDFDocument = require('pdfkit');

const COMPANY = () => process.env.COMPANY_NAME || 'Employee Hub';
const NAVY = '#12263F';
const BLUE = '#185FA5';
const GREY = '#5E5E5E';

const inr = (n) => 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const longDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const keyDate = (key) => longDate(`${key}T00:00:00Z`);

// Start a PDF that streams straight to the browser
const startPdf = (res, fileName, options = {}) => {
  const doc = new PDFDocument({ size: 'A4', margin: 50, ...options });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
  doc.pipe(res);
  return doc;
};

const header = (doc, title, subtitle = '') => {
  doc.rect(0, 0, doc.page.width, 80).fill(NAVY);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text(COMPANY(), 50, 26);
  doc.font('Helvetica').fontSize(11).fillColor('#B5D4F4').text(title, 50, 52);
  if (subtitle) doc.text(subtitle, 300, 52, { width: doc.page.width - 350, align: 'right' });
  doc.fillColor('#000000');
  doc.y = 110;
};

const footer = (doc, text) => {
  doc.fontSize(8).fillColor(GREY).text(text, 50, doc.page.height - 60, { width: doc.page.width - 100, align: 'center' });
};

// Two-column key / value block
const detailsGrid = (doc, pairs, top) => {
  const colW = (doc.page.width - 100) / 2;
  let y = top;
  for (let i = 0; i < pairs.length; i += 2) {
    [pairs[i], pairs[i + 1]].forEach((p, j) => {
      if (!p) return;
      const x = 50 + j * colW;
      doc.fontSize(8).fillColor(GREY).text(p[0].toUpperCase(), x, y);
      doc.fontSize(11).fillColor('#000000').text(String(p[1] ?? '-'), x, y + 11, { width: colW - 10 });
    });
    y += 34;
  }
  return y;
};

/**
 * Payslip
 */
const payslipPdf = (res, payslip, employee, monthLabel) => {
  const doc = startPdf(res, `payslip-${employee.employeeId}-${payslip.month}.pdf`);
  header(doc, 'Payslip', monthLabel);

  let y = detailsGrid(
    doc,
    [
      ['Employee name', employee.name],
      ['Employee ID', employee.employeeId],
      ['Department', employee.department],
      ['Designation', employee.designation],
      ['Working days', payslip.workingDays],
      ['Unpaid leave days', payslip.unpaidDays],
    ],
    110
  );

  // Earnings and deductions side by side
  y += 10;
  const colW = (doc.page.width - 100) / 2 - 10;
  const table = (x, title, rows, total) => {
    let ty = y;
    doc.rect(x, ty, colW, 22).fill(BLUE);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10).text(title, x + 8, ty + 7);
    doc.font('Helvetica').fillColor('#000000');
    ty += 22;
    rows.forEach(([label, value], i) => {
      if (i % 2 === 0) doc.rect(x, ty, colW, 20).fill('#F2F6FB');
      doc.fillColor('#000000').fontSize(10).text(label, x + 8, ty + 6);
      doc.text(inr(value), x, ty + 6, { width: colW - 8, align: 'right' });
      ty += 20;
    });
    doc.moveTo(x, ty).lineTo(x + colW, ty).strokeColor('#CCCCCC').stroke();
    doc.font('Helvetica-Bold').text(total[0], x + 8, ty + 6);
    doc.text(inr(total[1]), x, ty + 6, { width: colW - 8, align: 'right' });
    doc.font('Helvetica');
    return ty + 26;
  };
  const e = payslip.earnings;
  const d = payslip.deductions;
  const y1 = table(50, 'Earnings', [['Basic', e.basic], ['House rent allowance', e.hra], ['Special allowance', e.special], ['Bonus', e.bonus]], ['Gross earnings', payslip.gross]);
  const y2 = table(50 + colW + 20, 'Deductions', [['Provident fund', d.pf], ['Professional tax', d.professionalTax], ['Income tax (TDS)', d.incomeTax], ['Unpaid leave', d.unpaidLeave], ['Other', d.other]], ['Total deductions', payslip.totalDeductions]);

  y = Math.max(y1, y2) + 10;
  doc.rect(50, y, doc.page.width - 100, 40).fill('#E1F5EE');
  doc.fillColor('#085041').font('Helvetica-Bold').fontSize(14).text('Net pay', 64, y + 13);
  doc.text(inr(payslip.net), 50, y + 13, { width: doc.page.width - 114, align: 'right' });
  doc.font('Helvetica');

  footer(doc, `This is a computer-generated payslip from ${COMPANY()} and does not need a signature.`);
  doc.end();
};

/**
 * Relieving letter / experience certificate
 */
const letterPdf = (res, kind, employee, resignation) => {
  const isRelieving = kind === 'relieving';
  const title = isRelieving ? 'Relieving Letter' : 'Experience Certificate';
  const doc = startPdf(res, `${kind}-letter-${employee.employeeId}.pdf`);
  header(doc, title, longDate(resignation.completedAt || new Date()));

  const joined = longDate(employee.joiningDate);
  const lastDay = keyDate(resignation.lastWorkingDay || resignation.requestedLastDay);
  doc.fontSize(11).fillColor('#000000');
  doc.text(`Date: ${longDate(resignation.completedAt || new Date())}`, 50, 120);
  doc.moveDown(1.5);
  doc.font('Helvetica-Bold').text(isRelieving ? 'TO WHOMSOEVER IT MAY CONCERN' : 'EXPERIENCE CERTIFICATE', { align: 'center' });
  doc.font('Helvetica').moveDown(1.5);

  const p = (text) => doc.text(text, { align: 'justify', lineGap: 4 }).moveDown(1);
  if (isRelieving) {
    p(`This is to certify that ${employee.name} (Employee ID: ${employee.employeeId}) worked with ${COMPANY()} as ${employee.designation} in the ${employee.department} department from ${joined} to ${lastDay}.`);
    p(`${employee.name} resigned from the services of the company and has been relieved from duties with effect from the close of business on ${lastDay}. All dues have been settled and the company has no claims against ${employee.name}.`);
    p('We thank them for their contribution and wish them success in the future.');
  } else {
    p(`This is to certify that ${employee.name} (Employee ID: ${employee.employeeId}) was employed with ${COMPANY()} from ${joined} to ${lastDay}.`);
    p(`During this period, ${employee.name} worked as ${employee.designation} in the ${employee.department} department. We found them sincere, hardworking and dependable, and their conduct was good throughout.`);
    p('We wish them every success in their future career.');
  }

  doc.moveDown(2);
  doc.text('For ' + COMPANY());
  doc.moveDown(3);
  doc.font('Helvetica-Bold').text('Human Resources');
  doc.font('Helvetica').fillColor(GREY).fontSize(9).text('Authorised signatory');

  footer(doc, `This letter was generated by ${COMPANY()} on completion of the exit process.`);
  doc.end();
};

/**
 * Simple landscape table report
 */
const tablePdf = (res, fileName, title, subtitle, columns, rows) => {
  const doc = startPdf(res, fileName, { layout: 'landscape', margin: 40 });
  header(doc, title, subtitle);
  const totalW = columns.reduce((a, c) => a + c.width, 0);
  const scale = (doc.page.width - 80) / totalW;
  const widths = columns.map((c) => c.width * scale);

  const drawHeader = (y) => {
    doc.rect(40, y, doc.page.width - 80, 20).fill(BLUE);
    let x = 40;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
    columns.forEach((c, i) => {
      doc.text(c.header, x + 4, y + 6, { width: widths[i] - 8, ellipsis: true, lineBreak: false });
      x += widths[i];
    });
    doc.font('Helvetica').fillColor('#000000');
    return y + 20;
  };

  let y = drawHeader(100);
  rows.forEach((row, r) => {
    if (y > doc.page.height - 70) {
      doc.addPage();
      y = drawHeader(40);
    }
    if (r % 2 === 0) doc.rect(40, y, doc.page.width - 80, 18).fill('#F2F6FB');
    let x = 40;
    doc.fontSize(8).fillColor('#000000');
    columns.forEach((c, i) => {
      doc.text(String(row[c.key] ?? ''), x + 4, y + 5, { width: widths[i] - 8, ellipsis: true, lineBreak: false });
      x += widths[i];
    });
    y += 18;
  });
  if (!rows.length) doc.fontSize(10).fillColor(GREY).text('No records for this period.', 40, y + 10);
  doc.end();
};

module.exports = { payslipPdf, letterPdf, tablePdf, inr, longDate, keyDate };
