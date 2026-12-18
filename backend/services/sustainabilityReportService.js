const csvEscape = (value) => {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
};

const toCsv = (rows, columns) => {
  const header = columns.map((column) => csvEscape(column.label)).join(',');
  const body = rows.map((row) => columns.map((column) => csvEscape(column.value(row))).join(','));
  return [header, ...body].join('\r\n');
};

const escapePdfText = (value) =>
  String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const wrapLine = (value, maxLength = 92) => {
  const text = String(value || '');
  if (text.length <= maxLength) return [text];
  const words = text.split(/\s+/);
  const lines = [];
  let current = '';
  words.forEach((word) => {
    if ((current + ' ' + word).trim().length > maxLength) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  });
  if (current) lines.push(current);
  return lines;
};

const toPdf = (title, lines) => {
  const wrapped = [];
  wrapped.push(title);
  wrapped.push(`Generated: ${new Date().toISOString()}`);
  wrapped.push('AgriChain sustainability prototype report. Figures are record-based estimates, not certifications.');
  wrapped.push('');
  lines.forEach((line) => {
    wrapLine(line).forEach((part) => wrapped.push(part));
  });
  const visibleLines = wrapped.slice(0, 54);
  const contentLines = ['BT', '/F1 10 Tf', '40 800 Td', '14 TL'];
  visibleLines.forEach((line) => {
    contentLines.push(`(${escapePdfText(line)}) Tj`);
    contentLines.push('T*');
  });
  contentLines.push('ET');
  const stream = contentLines.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  objects.forEach((_, index) => {
    pdf += `${String(offsets[index + 1]).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
};

const buildLines = (assessment, batch) => {
  const lines = [];
  lines.push(`Batch: ${assessment.batchId} (${batch?.productName || 'Unknown product'})`);
  lines.push(`Assessment version: ${assessment.version} (${assessment.status})`);
  lines.push(`Methodology version: ${assessment.methodologyVersion}`);
  lines.push(`Computed at: ${assessment.computedAt ? new Date(assessment.computedAt).toISOString() : '-'}`);
  lines.push(`Boundary: ${assessment.boundary?.label || ''}`);
  lines.push('');
  lines.push('EMISSIONS BREAKDOWN');
  (assessment.breakdown || []).forEach((entry) => {
    lines.push(`- ${entry.category}: ${entry.emissionsKgCo2e} kg CO2e from ${entry.recordCount} record(s)`);
  });
  lines.push('');
  lines.push(`Total: ${assessment.totals?.kgCo2e} kg CO2e (${assessment.totals?.tCo2e} t CO2e)`);
  lines.push(
    `Intensity: ${assessment.intensity?.value ?? 'n/a'} ${assessment.intensity?.unit || ''}`.trim()
  );
  lines.push(
    `Data coverage: ${assessment.coverage?.percent}% (${assessment.coverage?.accountedRecords}/${assessment.coverage?.recordCount} records)`
  );
  lines.push(
    `Data quality: ${assessment.dataQuality?.score}/100 (${assessment.dataQuality?.confidence} confidence)`
  );
  lines.push('');
  lines.push('RECOMMENDATIONS');
  (assessment.recommendations || []).forEach((recommendation) => lines.push(`- ${recommendation}`));
  lines.push('');
  lines.push('DISCLAIMERS');
  (assessment.disclaimers || []).forEach((disclaimer) => lines.push(`- ${disclaimer}`));
  lines.push('');
  lines.push(`Assessment hash (SHA-256): ${assessment.assessmentHash || ''}`);
  lines.push(`Blockchain: ${assessment.blockchain?.message || 'Not anchored.'}`);
  return lines;
};

const buildAssessmentCsv = (assessment, batch) => {
  const rows = [
    { field: 'batchId', value: assessment.batchId },
    { field: 'productName', value: batch?.productName || '' },
    { field: 'assessmentVersion', value: assessment.version },
    { field: 'status', value: assessment.status },
    { field: 'methodologyVersion', value: assessment.methodologyVersion },
    { field: 'boundary', value: assessment.boundary?.label || '' },
    { field: 'totalKgCo2e', value: assessment.totals?.kgCo2e },
    { field: 'totalTco2e', value: assessment.totals?.tCo2e },
    { field: 'intensityValue', value: assessment.intensity?.value },
    { field: 'intensityUnit', value: assessment.intensity?.unit || '' },
    { field: 'coveragePercent', value: assessment.coverage?.percent },
    { field: 'dataQualityScore', value: assessment.dataQuality?.score },
    { field: 'dataQualityConfidence', value: assessment.dataQuality?.confidence },
    { field: 'computedAt', value: assessment.computedAt ? new Date(assessment.computedAt).toISOString() : '' },
    { field: 'assessmentHash', value: assessment.assessmentHash || '' },
  ];

  (assessment.breakdown || []).forEach((entry) => {
    rows.push({
      field: `breakdown.${entry.category}.kgCo2e`,
      value: entry.emissionsKgCo2e,
    });
    rows.push({
      field: `breakdown.${entry.category}.records`,
      value: entry.recordCount,
    });
  });

  return toCsv(rows, [
    { label: 'field', value: (row) => row.field },
    { label: 'value', value: (row) => row.value },
  ]);
};

const buildAssessmentPdf = (assessment, batch) =>
  toPdf(`Sustainability Assessment - ${assessment.batchId}`, buildLines(assessment, batch));

module.exports = {
  buildAssessmentCsv,
  buildAssessmentPdf,
};
