import { inArray } from 'drizzle-orm';
import { JobPayloadSchema } from '@intentra/contracts';
import type { Database } from '../db/client.js';
import { jobs } from '../db/schema.js';

export async function taskIdsOfJobs(
  db: Database,
  jobIds: readonly string[],
): Promise<Map<string, string | null>> {
  const unique = [...new Set(jobIds)];
  if (unique.length === 0) return new Map();
  const jobRows = await db
    .select({ id: jobs.id, payload: jobs.payload })
    .from(jobs)
    .where(inArray(jobs.id, unique));
  const taskByJob = new Map<string, string | null>();
  for (const job of jobRows) {
    const payload = JobPayloadSchema.safeParse(job.payload);
    taskByJob.set(job.id, payload.success ? (payload.data.taskId ?? null) : null);
  }
  return taskByJob;
}
