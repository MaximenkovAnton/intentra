import type { JobRow, StageRow } from '../db/schema.js';

export const compareIdsDesc = (a: string, b: string): number => (a === b ? 0 : a > b ? -1 : 1);

export const compareDatesDesc = (a: Date | null, b: Date | null): number => {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b.getTime() - a.getTime();
};

export const latestStageOrder = (a: StageRow, b: StageRow): number =>
  compareDatesDesc(a.startedAt, b.startedAt) || compareIdsDesc(a.id, b.id);

export const latestJobOrder = (a: JobRow, b: JobRow): number =>
  compareDatesDesc(a.finishedAt, b.finishedAt) ||
  compareDatesDesc(a.startedAt, b.startedAt) ||
  compareDatesDesc(a.createdAt, b.createdAt) ||
  compareIdsDesc(a.id, b.id);

export const activeJobOrder = (a: JobRow, b: JobRow): number =>
  compareDatesDesc(a.startedAt, b.startedAt) || compareIdsDesc(a.id, b.id);

export const isActiveJob = (job: JobRow): boolean =>
  job.status === 'offered' || job.status === 'running';
