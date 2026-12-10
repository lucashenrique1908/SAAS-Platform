export const REPORTING_SOURCES = Symbol('REPORTING_SOURCES');

export type ReportWindow = { start: string; end: string };

export interface ReportingSource {
  readonly key: string;
  readonly legacyOperations?: boolean;
  read(
    organizationId: string,
    window: ReportWindow,
    timezone: string,
  ): Promise<Record<string, unknown>>;
}
