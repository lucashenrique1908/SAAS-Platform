import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GitlabProvider1765900002000 implements MigrationInterface {
  private async providers(runner: QueryRunner, gitlab: boolean) {
    for (const table of ['developer_integrations', 'developer_oauth_states']) {
      await runner.query(`ALTER TABLE "${table}" DROP CONSTRAINT "ck_${table}_provider",
 ADD CONSTRAINT "ck_${table}_provider" CHECK(provider IN ('github','linkedin','google_calendar'${gitlab ? ",'gitlab'" : ''}))`);
    }
  }
  async up(runner: QueryRunner) {
    await this.providers(runner, true);
  }
  async down(runner: QueryRunner) {
    await this.providers(runner, false);
  }
}
