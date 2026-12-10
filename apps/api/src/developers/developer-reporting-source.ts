import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type {
  ReportWindow,
  ReportingSource,
} from '../reporting/reporting-source.js';

@Injectable()
export class DeveloperReportingSource implements ReportingSource {
  readonly key = 'developer';

  constructor(private readonly data: DataSource) {}

  async read(organizationId: string, window: ReportWindow, timezone: string) {
    const [result] = await this.data.query<Record<string, number>[]>(
      `WITH bounds AS (
        SELECT $2::date::timestamp AT TIME ZONE $4 AS starts,
          ($3::date + 1)::timestamp AT TIME ZONE $4 AS ends
      )
      SELECT
        (SELECT count(*)::int FROM developer_work_history CROSS JOIN bounds
          WHERE organization_id=$1 AND event='project.created'
            AND occurred_at>=starts AND occurred_at<ends) AS "projectsCreated",
        (SELECT count(*)::int FROM developer_work_tasks CROSS JOIN bounds
          WHERE organization_id=$1 AND completed_at>=starts AND completed_at<ends) AS "tasksCompleted",
        (SELECT count(*)::int FROM developer_work_iterations
          WHERE organization_id=$1 AND starts_on<=$3::date AND ends_on>=$2::date) AS "activeIterations",
        (SELECT count(*)::int FROM developer_recruitment_applications CROSS JOIN bounds
          WHERE organization_id=$1 AND created_at>=starts AND created_at<ends) AS "applicationsReceived"`,
      [organizationId, window.start, window.end, timezone],
    );
    return result;
  }
}
