import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  calculatePercentage,
  computeAutoFeedback,
  formatAssessmentTitleForReport,
  formatOrdinal,
} from './constants';
import { buildSubjectMatrix, computeTermProgression } from './ranking';
import type { AssessmentResult, RankedLearner, School } from './types';

function safeFileName(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'report';
}

function addFittedDataUrlImage(
  doc: jsPDF,
  dataUrl: string | undefined,
  boxX: number,
  boxBottomY: number,
  maxW: number,
  maxH: number,
  align: 'left' | 'center' = 'left',
): void {
  if (!dataUrl) return;
  const isPng = dataUrl.startsWith('data:image/png;base64,');
  const isJpeg = dataUrl.startsWith('data:image/jpeg;base64,');
  if (!isPng && !isJpeg) return;
  const format = isPng ? 'PNG' : 'JPEG';
  try {
    const props = doc.getImageProperties(dataUrl);
    const ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 1;
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    const drawX = align === 'center' ? boxX + (maxW - drawW) / 2 : boxX;
    const drawY = boxBottomY - drawH;
    doc.addImage(dataUrl, format, drawX, drawY, drawW, drawH);
  } catch {
    // Ignore malformed image data URLs
  }
}

function drawReportCardPage(
  doc: jsPDF,
  school: School,
  entry: RankedLearner,
  termLabel: string,
  rankedCount: number,
  isFirstPage: boolean,
  allResults?: AssessmentResult[],
) {
  if (!isFirstPage) {
    doc.addPage('a4', 'portrait');
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const accent: [number, number, number] = [27, 67, 50];
  const ink: [number, number, number] = [17, 24, 39];
  const muted: [number, number, number] = [71, 85, 105];
  const rule: [number, number, number] = [203, 213, 225];

  // Outer fine academic border
  doc.setDrawColor(...rule);
  doc.setLineWidth(0.35);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  // Header accent bar
  doc.setFillColor(...accent);
  doc.rect(10, 10, pageWidth - 20, 4, 'F');

  let y = 22;

  // Optional School Crest / Logo
  if (school.logoDataUrl && (school.logoDataUrl.startsWith('data:image/png;base64,') || school.logoDataUrl.startsWith('data:image/jpeg;base64,'))) {
    try {
      const format = school.logoDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      const logoSize = 18;
      doc.addImage(school.logoDataUrl, format, (pageWidth - logoSize) / 2, y - 4, logoSize, logoSize);
      y += 20;
    } catch {
      y = 26;
    }
  } else {
    y = 26;
  }

  // School Name
  doc.setFont('times', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...ink);
  doc.text(school.name.toUpperCase(), pageWidth / 2, y, { align: 'center', maxWidth: contentWidth });
  y += 6.5;

  // School Motto
  if (school.motto) {
    doc.setFont('times', 'italic');
    doc.setFontSize(10.5);
    doc.setTextColor(...muted);
    doc.text(`"${school.motto}"`, pageWidth / 2, y, { align: 'center', maxWidth: contentWidth });
    y += 5.5;
  }

  // Contact line (location & phone)
  const contactParts = [school.location, school.phone ? `Tel: ${school.phone}` : ''].filter(Boolean);
  if (contactParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...muted);
    doc.text(contactParts.join('  •  '), pageWidth / 2, y, { align: 'center', maxWidth: contentWidth });
    y += 6;
  }

  // Divider rule
  doc.setDrawColor(...accent);
  doc.setLineWidth(0.7);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // Document Title
  const fullTermHeading = school.academicYear ? `${termLabel}  •  ${school.academicYear}` : termLabel;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...accent);
  doc.text(`PUPIL ACADEMIC REPORT CARD  —  ${fullTermHeading.toUpperCase()}`, pageWidth / 2, y, { align: 'center' });
  y += 8;

  // Learner Summary Strip (clean shaded band)
  const hasAttendance =
    entry.learner.daysPresent !== null &&
    entry.learner.daysPresent !== undefined &&
    entry.learner.totalDays !== null &&
    entry.learner.totalDays !== undefined &&
    entry.learner.totalDays > 0;
  const hasConduct = Boolean(entry.learner.conduct?.trim());
  const bandHeight = hasAttendance || hasConduct ? 31 : 24;

  doc.setFillColor(244, 246, 248);
  doc.setDrawColor(...rule);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, contentWidth, bandHeight, 'FD');

  const positionText =
    entry.rank !== null && rankedCount > 0
      ? `${formatOrdinal(entry.rank)} of ${rankedCount}${entry.isTied ? ' (Tied)' : ''}`
      : 'Not Ranked';
  const avgText = entry.averagePercent !== null ? `${entry.averagePercent.toFixed(1)}%` : '—';

  // Left column
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text('PUPIL NAME', marginX + 4, y + 6);
  doc.text('GRADE / CLASS', marginX + 4, y + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...ink);
  doc.text(entry.learner.name, marginX + 34, y + 6, { maxWidth: 68 });
  doc.text(entry.learner.grade, marginX + 34, y + 15, { maxWidth: 68 });

  // Right column
  const colRightLabel = marginX + contentWidth * 0.56;
  const colRightVal = marginX + contentWidth * 0.77;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text('CLASS POSITION', colRightLabel, y + 6);
  doc.text('AVERAGE / GRADE', colRightLabel, y + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...ink);
  doc.text(positionText, colRightVal, y + 6);
  doc.text(`${avgText} (${entry.gradeLabel})`, colRightVal, y + 15);

  if (hasAttendance || hasConduct) {
    doc.setDrawColor(...rule);
    doc.setLineWidth(0.2);
    doc.line(marginX + 4, y + 20, pageWidth - marginX - 4, y + 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text('ATTENDANCE', marginX + 4, y + 26.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...ink);
    doc.text(
      hasAttendance ? `${entry.learner.daysPresent} / ${entry.learner.totalDays} days` : '—',
      marginX + 34,
      y + 26.5,
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text('CONDUCT', colRightLabel, y + 26.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...ink);
    doc.text(hasConduct ? (entry.learner.conduct ?? '—') : '—', colRightVal, y + 26.5);
  }

  y += bandHeight + 6;

  // Subject Results Table
  const useColumnar = termLabel !== 'All Terms';
  const formatCell = (r: AssessmentResult | null): string => {
    if (!r) return '—';
    const pct = calculatePercentage(r.score, r.maxScore);
    if (r.maxScore === 100) return `${pct.toFixed(0)}%`;
    return `${pct.toFixed(0)}%\n(${r.score}/${r.maxScore})`;
  };

  let finalTableY = y + 30;

  if (useColumnar) {
    const { rows, otherResults } = buildSubjectMatrix(entry.results, school.gradingScale ?? 'ecz');
    const matrixBody = rows.map((row) => [
      row.subject,
      formatCell(row.test1),
      formatCell(row.midtest),
      formatCell(row.endOfTerm),
      `${row.averagePercent.toFixed(1)}%`,
      row.gradeLabel,
      row.feedback || computeAutoFeedback(row.averagePercent),
    ]);

    if (matrixBody.length > 0 || otherResults.length === 0) {
      autoTable(doc, {
        startY: y,
        margin: { left: marginX, right: marginX },
        head: [['Subject', 'Test 1', 'Midtest', 'End of Term', 'Avg', 'Grade', 'Teacher Feedback']],
        body:
          matrixBody.length > 0
            ? matrixBody
            : [['No results recorded for the selected filters.', '', '', '', '', '', '']],
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8.5,
          textColor: ink,
          lineColor: rule,
          lineWidth: 0.25,
          cellPadding: 3,
          valign: 'middle',
        },
        headStyles: {
          fillColor: accent,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
          halign: 'center',
        },
        columnStyles: {
          0: { cellWidth: 38, fontStyle: 'bold', halign: 'left' },
          1: { cellWidth: 19, halign: 'center' },
          2: { cellWidth: 19, halign: 'center' },
          3: { cellWidth: 23, halign: 'center' },
          4: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
          5: { cellWidth: 20, halign: 'center' },
          6: { cellWidth: 'auto', halign: 'left' },
        },
        didParseCell(data) {
          if (data.section === 'head' && (data.column.index === 0 || data.column.index === 6)) {
            data.cell.styles.halign = 'left';
          }
          if (matrixBody.length === 0 && data.section === 'body' && data.column.index === 0) {
            data.cell.colSpan = 7;
            data.cell.styles.halign = 'center';
            data.cell.styles.textColor = muted;
            data.cell.styles.fontStyle = 'italic';
          }
        },
      });
      finalTableY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
    } else {
      finalTableY = y;
    }

    if (otherResults.length > 0) {
      const otherStartY = matrixBody.length > 0 ? finalTableY + 5 : y;
      const otherRows = otherResults.map((r) => {
        const pct = calculatePercentage(r.score, r.maxScore);
        return [
          r.subject,
          formatAssessmentTitleForReport(r.title, r.term, termLabel),
          `${r.score} / ${r.maxScore}`,
          `${pct.toFixed(1)}%`,
          r.gradeLabel,
          r.feedback || computeAutoFeedback(pct),
        ];
      });
      autoTable(doc, {
        startY: otherStartY,
        margin: { left: marginX, right: marginX },
        head: [['Subject', 'Other Assessment', 'Score', '%', 'Grade', 'Teacher Feedback']],
        body: otherRows,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8.5,
          textColor: ink,
          lineColor: rule,
          lineWidth: 0.25,
          cellPadding: 3,
          valign: 'middle',
        },
        headStyles: {
          fillColor: accent,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        columnStyles: {
          0: { cellWidth: 34, fontStyle: 'bold' },
          1: { cellWidth: 42 },
          2: { cellWidth: 22, halign: 'right' },
          3: { cellWidth: 16, halign: 'right' },
          4: { cellWidth: 18, halign: 'center' },
          5: { cellWidth: 'auto' },
        },
      });
      finalTableY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? otherStartY + 24;
    }
  } else {
    const tableRows = entry.results.map((r) => {
      const pct = calculatePercentage(r.score, r.maxScore);
      return [
        r.subject,
        formatAssessmentTitleForReport(r.title, r.term, termLabel),
        `${r.score} / ${r.maxScore}`,
        `${pct.toFixed(1)}%`,
        r.gradeLabel,
        r.feedback || computeAutoFeedback(pct),
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['Subject', 'Assessment Title', 'Score', '%', 'Grade', 'Teacher Feedback']],
      body:
        tableRows.length > 0
          ? tableRows
          : [['No results recorded for the selected filters.', '', '', '', '', '']],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: ink,
        lineColor: rule,
        lineWidth: 0.25,
        cellPadding: 3,
        valign: 'middle',
      },
      headStyles: {
        fillColor: accent,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      columnStyles: {
        0: { cellWidth: 34, fontStyle: 'bold' },
        1: { cellWidth: 42 },
        2: { cellWidth: 22, halign: 'right' },
        3: { cellWidth: 16, halign: 'right' },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 'auto' },
      },
      didParseCell(data) {
        if (tableRows.length === 0 && data.section === 'body' && data.column.index === 0) {
          data.cell.colSpan = 6;
          data.cell.styles.halign = 'center';
          data.cell.styles.textColor = muted;
          data.cell.styles.fontStyle = 'italic';
        }
      },
    });
    finalTableY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
  }

  let afterY = finalTableY + 8;

  // Overall Totals row summary
  if (entry.results.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...ink);
    doc.text(
      `Total Assessments: ${entry.results.length}   |   Aggregate Marks: ${entry.totalScore} / ${entry.totalMaxScore}   |   Overall Average: ${avgText}   |   Standing: ${entry.gradeLabel}`,
      marginX,
      afterY,
    );
    afterY += 10;
  }

  // Optional Term-over-Term progression summary line
  const sigAreaTop = pageHeight - 50;
  if (allResults && allResults.length > 0) {
    const progression = computeTermProgression(entry.learner.id, allResults);
    const populated = progression.filter((t) => t.averagePercent !== null);
    if (populated.length >= 2 && afterY + 8 <= sigAreaTop) {
      const summary = progression
        .map((t) => `${t.term}: ${t.averagePercent !== null ? `${t.averagePercent.toFixed(1)}%` : '—'}`)
        .join('    |    ');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...muted);
      doc.text(`TERM PROGRESS:   ${summary}`, marginX, afterY);
      afterY += 8;
    }
  }

  // General Comment Box (ensure it stays above signature lines)
  const hasTermDates = Boolean(school.closingDate?.trim() || school.nextTermDate?.trim());
  const dateStripReserve = hasTermDates ? 8 : 0;
  const commentBoxHeight = Math.max(22, Math.min(40, sigAreaTop - afterY - 10 - dateStripReserve));
  if (afterY + 22 <= sigAreaTop - dateStripReserve) {
    doc.setDrawColor(...rule);
    doc.setFillColor(250, 251, 252);
    doc.rect(marginX, afterY, contentWidth, commentBoxHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...accent);
    doc.text('GENERAL COMMENT', marginX + 4, afterY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...ink);
    const commentText = entry.learner.notes.trim() || 'No general comment recorded.';
    const wrapped = doc.splitTextToSize(commentText, contentWidth - 8);
    doc.text(wrapped.slice(0, 5), marginX + 4, afterY + 12.5);
    afterY += commentBoxHeight + 5;
  }

  // Closing Date / Next Term Opens line
  if (hasTermDates && afterY <= sigAreaTop) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...muted);
    if (school.closingDate?.trim()) {
      doc.text(`Term Closing Date: ${school.closingDate}`, marginX, afterY);
    }
    if (school.nextTermDate?.trim()) {
      doc.text(`Next Term Opens: ${school.nextTermDate}`, pageWidth - marginX, afterY, { align: 'right' });
    }
  }

  // Signature Lines (strictly Head Teacher bottom-left, Class Teacher bottom-right; NO Parent/Guardian field)
  const lineY = pageHeight - 28;
  const lineWidth = 48;

  // Bottom-Left: Head Teacher (+ optional uploaded signature)
  if (school.headTeacherSignatureDataUrl) {
    addFittedDataUrlImage(doc, school.headTeacherSignatureDataUrl, marginX, lineY - 1, lineWidth, 16, 'center');
  }
  doc.setDrawColor(...ink);
  doc.setLineWidth(0.35);
  doc.line(marginX, lineY, marginX + lineWidth, lineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...ink);
  doc.text('Head Teacher', marginX, lineY + 5);
  if (school.headTeacher) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(school.headTeacher, marginX, lineY + 9.5);
  }

  // Center: Optional Official School Datestamp / Stamp
  if (school.dateStampDataUrl) {
    const stampMaxW = 36;
    const stampMaxH = 24;
    addFittedDataUrlImage(
      doc,
      school.dateStampDataUrl,
      (pageWidth - stampMaxW) / 2,
      lineY + 10,
      stampMaxW,
      stampMaxH,
      'center',
    );
  }

  // Bottom-Right: Class Teacher (+ optional uploaded signature)
  const rightLineStart = pageWidth - marginX - lineWidth;
  if (school.classTeacherSignatureDataUrl) {
    addFittedDataUrlImage(doc, school.classTeacherSignatureDataUrl, rightLineStart, lineY - 1, lineWidth, 16, 'center');
  }
  doc.setDrawColor(...ink);
  doc.line(rightLineStart, lineY, pageWidth - marginX, lineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...ink);
  doc.text('Class Teacher', rightLineStart, lineY + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.text(`Issued: ${new Date().toLocaleDateString()}`, rightLineStart, lineY + 9.5);
}

export function exportLearnerReportCardPdf(
  school: School,
  entry: RankedLearner,
  termLabel: string,
  rankedCount: number,
  allResults?: AssessmentResult[],
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawReportCardPage(doc, school, entry, termLabel, rankedCount, true, allResults);
  const fileName = `${safeFileName(school.name)}_${safeFileName(entry.learner.name)}_${safeFileName(termLabel)}.pdf`;
  doc.save(fileName);
}

export function exportAllReportCardsPdf(
  school: School,
  entries: RankedLearner[],
  termLabel: string,
  gradeLabel: string,
  allResults?: AssessmentResult[],
): void {
  if (entries.length === 0) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const rankedCount = entries.filter((e) => e.rank !== null).length;
  entries.forEach((entry, idx) => {
    drawReportCardPage(doc, school, entry, termLabel, rankedCount, idx === 0, allResults);
  });
  const fileName = `${safeFileName(school.name)}_${safeFileName(gradeLabel)}_${safeFileName(termLabel)}_Report_Cards.pdf`;
  doc.save(fileName);
}

export function exportClassRankingPdf(
  school: School,
  entries: RankedLearner[],
  termLabel: string,
  gradeLabel: string,
  subjectLabel: string,
): void {
  if (entries.length === 0) return;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const accent: [number, number, number] = [27, 67, 50];
  const ink: [number, number, number] = [17, 24, 39];
  const muted: [number, number, number] = [71, 85, 105];

  doc.setFillColor(...accent);
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('times', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...ink);
  doc.text(school.name.toUpperCase(), marginX, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...muted);
  const contact = [school.location, school.phone ? `Tel: ${school.phone}` : ''].filter(Boolean).join('  •  ');
  if (contact) doc.text(contact, marginX, 21.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...accent);
  doc.text(
    `CLASS RANKING SUMMARY  —  ${gradeLabel}  •  ${termLabel}${subjectLabel !== 'All Subjects' ? `  •  ${subjectLabel}` : ''}`,
    marginX,
    29,
  );

  const rankedOnly = entries.filter((e) => e.rank !== null);
  const classAvg =
    rankedOnly.length > 0
      ? (rankedOnly.reduce((sum, e) => sum + (e.averagePercent ?? 0), 0) / rankedOnly.length).toFixed(1)
      : '—';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...muted);
  doc.text(
    `Pupils Listed: ${entries.length}  |  Ranked: ${rankedOnly.length}  |  Class Average: ${classAvg === '—' ? '—' : `${classAvg}%`}  |  Generated: ${new Date().toLocaleDateString()}`,
    marginX,
    34.5,
  );

  const rows = entries.map((e) => [
    e.rank !== null ? `${e.rank}${e.isTied ? '=' : ''}` : '—',
    e.learner.name,
    e.learner.grade,
    String(e.results.length),
    e.results.length > 0 ? `${e.totalScore} / ${e.totalMaxScore}` : '—',
    e.averagePercent !== null ? `${e.averagePercent.toFixed(1)}%` : '—',
    e.gradeLabel,
    e.learner.notes ? e.learner.notes.slice(0, 90) : '—',
  ]);

  autoTable(doc, {
    startY: 39,
    margin: { left: marginX, right: marginX, bottom: 26 },
    head: [['Rank', 'Pupil Name', 'Grade / Class', 'Items', 'Aggregate', 'Average %', 'Grade', 'General Comment']],
    body: rows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: ink,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      cellPadding: 2.8,
    },
    headStyles: {
      fillColor: accent,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 56, fontStyle: 'bold' },
      2: { cellWidth: 30 },
      3: { cellWidth: 16, halign: 'right' },
      4: { cellWidth: 28, halign: 'right' },
      5: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 22, halign: 'center' },
      7: { cellWidth: 'auto' },
    },
  });

  // Footer signature lines on final page
  const lineY = pageHeight - 16;
  const footerLineWidth = 46;
  if (school.headTeacherSignatureDataUrl) {
    addFittedDataUrlImage(doc, school.headTeacherSignatureDataUrl, marginX, lineY - 1, footerLineWidth, 12, 'center');
  }
  doc.setDrawColor(...ink);
  doc.setLineWidth(0.35);
  doc.line(marginX, lineY, marginX + footerLineWidth, lineY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...ink);
  doc.text(`Head Teacher${school.headTeacher ? `: ${school.headTeacher}` : ''}`, marginX, lineY + 4.5);

  if (school.dateStampDataUrl) {
    addFittedDataUrlImage(doc, school.dateStampDataUrl, (pageWidth - 30) / 2, lineY + 6, 30, 18, 'center');
  }

  const rightStart = pageWidth - marginX - footerLineWidth;
  if (school.classTeacherSignatureDataUrl) {
    addFittedDataUrlImage(doc, school.classTeacherSignatureDataUrl, rightStart, lineY - 1, footerLineWidth, 12, 'center');
  }
  doc.line(rightStart, lineY, pageWidth - marginX, lineY);
  doc.text('Class Teacher', rightStart, lineY + 4.5);

  const fileName = `${safeFileName(school.name)}_${safeFileName(gradeLabel)}_${safeFileName(termLabel)}_Ranking.pdf`;
  doc.save(fileName);
}
