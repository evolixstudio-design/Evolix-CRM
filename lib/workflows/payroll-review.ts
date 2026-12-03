/** Display the existing approval prerequisites. The server recalculates them before approval. */
export function payrollReviewBlockers(run: {status?:string;periodEnd: string; payslips?: {notes?: string | null}[]}, now = Date.now()): string[] {
  if(run.status==='LOCKED'||run.status==='PAID')return [];
  const blockers: string[] = [];
  const end = new Date(run.periodEnd).getTime();
  if (!Number.isFinite(end) || end + 6 * 3600000 >= now) blockers.push('Wait until the period closes at the 06:00 workday boundary.');
  if (!run.payslips?.length) blockers.push('Calculate and review at least one payslip before approval.');
  for (const slip of run.payslips || []) {
    try {
      const notes = JSON.parse(slip.notes || '{}');
      if (!Array.isArray(notes.exceptions)) blockers.push('Regenerate this legacy payslip to verify its review evidence.');
      else blockers.push(...notes.exceptions.filter((value: unknown): value is string => typeof value === 'string'));
    } catch { blockers.push('Regenerate this payslip to verify its review evidence.'); }
  }
  return Array.from(new Set(blockers));
}
