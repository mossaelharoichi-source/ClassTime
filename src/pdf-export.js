import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { downloadBlob, shareFileBlob } from './download.js';

function formatHoursLabel(value) {
  const rounded = Math.round(Number(value) * 100) / 100;
  return `${rounded} h`;
}

export function createPdfReportBlob(report, theme, profile = {}) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const colon = report.lang === 'fr' ? ' : ' : ': ';
  const isSummary = report.mode === 'summary';
  const teacherName = String(profile.teacherName || '').trim();
  const teacherNote = String(profile.teacherNote || '').trim();

  // 1. Header Banner in active Theme Color
  const headerY = 14;
  const headerH = teacherName ? 33 : 29;
  doc.setFillColor(...theme.darkRgb);
  doc.roundedRect(margin, headerY, contentWidth, headerH, 3, 3, 'F');

  doc.setFillColor(...theme.primaryRgb);
  doc.roundedRect(margin, headerY, 4, headerH, 2, 2, 'F');

  // Brand tag top-right
  doc.setFillColor(...theme.primaryRgb);
  doc.roundedRect(pageWidth - margin - 26, headerY + 4.5, 21, 6.5, 1.8, 1.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...theme.onPrimaryRgb);
  doc.text('ClassTime', pageWidth - margin - 15.5, headerY + 8.9, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...theme.onDarkRgb);
  const titleLines = doc.splitTextToSize(report.title, contentWidth - 36);
  doc.text(titleLines[0] || report.title, margin + 8, headerY + 11.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...theme.softRgb);
  const subtitleText = `${report.periodLabel}${colon}${report.periodText}   |   ${report.generatedText}`;
  const subtitleLines = doc.splitTextToSize(subtitleText, contentWidth - 14);
  doc.text(subtitleLines[0] || subtitleText, margin + 8, headerY + 19);

  if (teacherName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...theme.onDarkRgb);
    const teacherLine = teacherNote ? `${teacherName}  ·  ${teacherNote}` : teacherName;
    doc.text(doc.splitTextToSize(teacherLine, contentWidth - 16)[0] || teacherLine, margin + 8, headerY + 26.5);
  }

  // 2. Summary & Info Cards Row
  const cardsY = headerY + headerH + 6;
  const cardsH = 19;
  const kpiW = 39;
  const gap = 4;
  const infoW = contentWidth - kpiW * 2 - gap * 2;

  // Primary Info Card (Student or Active Students Count)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cardsY, infoW, cardsH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text((isSummary ? report.summaryScopeLabel : report.studentLabel).toUpperCase(), margin + 4.5, cardsY + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  const mainInfo = isSummary
    ? `${report.activeStudentsCount || 0} ${report.studentsCountWord || 'students'}`
    : report.studentName || '—';
  const mainLine = doc.splitTextToSize(mainInfo, infoW - 9)[0] || mainInfo;
  if (!isSummary && report.studentLevel) {
    doc.text(mainLine, margin + 4.5, cardsY + 11.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(doc.splitTextToSize(report.studentLevel, infoW - 9)[0] || report.studentLevel, margin + 4.5, cardsY + 16.4);
  } else {
    doc.text(mainLine, margin + 4.5, cardsY + 13.5);
  }

  // Total Hours KPI Card (Themed)
  const kpi1X = margin + infoW + gap;
  doc.setFillColor(...theme.softRgb);
  doc.setDrawColor(...theme.softBorderRgb);
  doc.roundedRect(kpi1X, cardsY, kpiW, cardsH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(report.totalLabel.toUpperCase(), kpi1X + 4, cardsY + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...theme.primaryRgb);
  doc.text(formatHoursLabel(report.totalHours), kpi1X + 4, cardsY + 14.2);

  // Total Sessions KPI Card
  const kpi2X = kpi1X + kpiW + gap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(kpi2X, cardsY, kpiW, cardsH, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(report.sessionsLabel.toUpperCase(), kpi2X + 4, cardsY + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(String(report.totalSessions), kpi2X + 4, cardsY + 14.2);

  // 3. Table or Empty State
  const tableStartY = cardsY + cardsH + 6;

  if (report.rows.length === 0) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, tableStartY, contentWidth, 22, 2.5, 2.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(report.emptyText, pageWidth / 2, tableStartY + 12.5, { align: 'center' });
  } else {
    const bodyRows = isSummary
      ? report.rows.map((r) => [
          r.student,
          r.level || '—',
          String(r.sessionsCount),
          r.shareText,
          formatHoursLabel(r.hours)
        ])
      : report.rows.map((r) => [
          r.date,
          r.day,
          r.student,
          r.noteText || r.level || '—',
          r.status && r.status !== 'completed' ? `0 h (${r.statusLabel})` : formatHoursLabel(r.hours)
        ]);

    const columnStyles = isSummary
      ? {
          2: { halign: 'right', cellWidth: 24 },
          3: { halign: 'right', cellWidth: 24 },
          4: { halign: 'right', fontStyle: 'bold', cellWidth: 24 }
        }
      : {
          0: { cellWidth: 24 },
          1: { cellWidth: 25 },
          4: { halign: 'right', fontStyle: 'bold', cellWidth: 26 }
        };

    autoTable(doc, {
      startY: tableStartY,
      margin: { top: 14, right: margin, bottom: 18, left: margin },
      head: [report.headers],
      body: bodyRows,
      foot: [
        [
          {
            content: report.totalLabel,
            colSpan: 4,
            styles: { halign: 'right' }
          },
          {
            content: formatHoursLabel(report.totalHours),
            styles: { halign: 'right' }
          }
        ]
      ],
      showFoot: 'lastPage',
      theme: 'grid',
      headStyles: {
        fillColor: theme.primaryRgb,
        textColor: theme.onPrimaryRgb,
        fontStyle: 'bold',
        fontSize: 9.2,
        cellPadding: { top: 3.2, right: 3.2, bottom: 3.2, left: 3.2 },
        lineColor: theme.primaryRgb,
        lineWidth: 0.2
      },
      bodyStyles: {
        textColor: [15, 23, 42],
        fontSize: 9,
        cellPadding: { top: 2.8, right: 3.2, bottom: 2.8, left: 3.2 },
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
        valign: 'middle'
      },
      alternateRowStyles: {
        fillColor: theme.softRgb
      },
      footStyles: {
        fillColor: theme.softRgb,
        textColor: theme.darkRgb,
        fontStyle: 'bold',
        fontSize: 9.5,
        cellPadding: { top: 3.2, right: 3.2, bottom: 3.2, left: 3.2 },
        lineColor: theme.primaryRgb,
        lineWidth: { top: 0.5, right: 0.2, bottom: 0.2, left: 0.2 }
      },
      columnStyles
    });
  }

  // 4. Page Footer across all pages
  const totalPages = doc.getNumberOfPages();
  const footerLeft = teacherNote && !teacherName
    ? `ClassTime  ·  ${teacherNote}`
    : `ClassTime  ·  ${report.generatedText}`;

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLeft, margin, pageHeight - 8);
    doc.text(`Page ${i} / ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  return doc.output('blob');
}

export function downloadPdfReport(report, filename, theme, profile = {}) {
  const pdfBlob = createPdfReportBlob(report, theme, profile);
  downloadBlob(pdfBlob, filename);
}

export function sharePdfReport(report, filename, theme, profile = {}) {
  const pdfBlob = createPdfReportBlob(report, theme, profile);
  return shareFileBlob(pdfBlob, filename, report.title);
}
