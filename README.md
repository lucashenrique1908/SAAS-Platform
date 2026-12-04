# SaaS Platform

### A Modular, Multi-Tenant Business Management Platform

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)

![Status](https://img.shields.io/badge/Status-Active_Development-blue)
![Architecture](https://img.shields.io/badge/Architecture-Modular_Monorepo-purple)
![Testing](https://img.shields.io/badge/Testing-Unit_%26_E2E-green)

## Overview

SaaS Platform is a full-stack, multi-tenant business management application designed to provide different industries with a centralized digital workspace.

The project addresses a common challenge faced by small and medium-sized businesses: managing customers, professionals, appointments, payments, communication and business performance across disconnected systems.

Instead of building separate applications for each industry, this platform uses a shared infrastructure with specialized business modules.

Each organization can manage its own workspace, team members, permissions and industry-specific operations while maintaining data isolation.

The project is under active development, with a strong focus on scalability, maintainability, security, automated testing and real-world business requirements.

---

## Project Objectives

- Build a reusable SaaS architecture for multiple industries.
- Provide centralized business management through independent workspaces.
- Implement secure authentication and role-based authorization.
- Maintain strict data isolation between organizations.
- Support complex scheduling and financial business rules.
- Develop reusable frontend components and backend services.
- Establish reliable automated testing and continuous integration.
- Prepare the platform for future external service integrations and production deployment.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Backend | NestJS, Node.js, TypeScript |
| Database | PostgreSQL |
| ORM | TypeORM |
| Authentication | Server-side sessions, Argon2id |
| API | REST API |
| Testing | Vitest, Unit Testing, E2E Testing |
| Infrastructure | Docker, Docker Compose |
| CI/CD | GitHub Actions |
| Version Control | Git, GitHub |
| Architecture | Modular Monorepo, Multi-Tenant Architecture |

---

## System Architecture

The platform is structured as a modular monorepo using npm workspaces.

The frontend and backend are independently organized while sharing a consistent development environment.

### Architecture Overview

```mermaid
flowchart TD
    U[Users and Business Owners] --> W[Next.js Web Application]
    C[Public Customers] --> W
    W --> BFF[Backend for Frontend]
    BFF --> API[NestJS REST API]

    API --> CORE[Core Platform]
    API --> MOD[Business Modules]
    API --> SHARED[Shared Business Services]

    CORE --> AUTH[Authentication]
    CORE --> ORG[Organizations]
    CORE --> RBAC[Roles and Permissions]

    MOD --> DEV[Developer]
    MOD --> BAR[Barber]
    MOD -.-> HAIR[Hairdresser - Planned]
    MOD -.-> DEN[Dentist - Planned]

    SHARED --> FIN[Finance]
    SHARED --> REP[Reporting]
    SHARED --> BOOK[Public Booking]
    SHARED --> NOT[Notifications]

    AUTH --> DB[(PostgreSQL)]
    ORG --> DB
    RBAC --> DB
    MOD --> DB
    SHARED --> DB

    NOT -.-> EXT[External Providers]
```

The architecture is evolving incrementally to support shared business services without introducing unnecessary dependencies between industry-specific modules.

---

## Core Platform

### Authentication and Security

- User registration and authentication.
- Secure password hashing using Argon2id.
- Server-side session management.
- Session expiration and revocation.
- Password recovery.
- CSRF protection.
- Request validation.
- Rate limiting.
- Environment-based configuration.
- Protected API endpoints.

### Multi-Tenant Organizations

- Independent organization workspaces.
- Organization-specific data isolation.
- Organization switching.
- Team management.
- Member invitations.
- Module activation.
- Organization settings.
- Activity tracking.

### Role-Based Access Control

| Role | Responsibilities |
|---|---|
| Owner | Organization ownership and full administrative access |
| Admin | Administrative and operational management |
| Member | Restricted access based on assigned responsibilities |

Authorization is enforced at the backend level rather than relying exclusively on frontend visibility.

---

## Business Modules

### Developer Module

A dedicated workspace designed to help software developers organize and manage their professional information.

Features include:

- Professional profile management.
- Technical skills.
- Work experience.
- Education.
- Certifications.
- Project management.
- Professional documents and files.
- Learning roadmaps.
- External integration records.
- Public professional profiles.

The module is scheduled for further functional expansion.

### Barber Module

A business management module designed for barbershops and independent professionals.

Implemented capabilities include:

#### Customer Management

- Customer registration.
- Contact information.
- Customer records.
- Appointment history.
- Organization-level data isolation.

#### Professional Management

- Professional profiles.
- Professionals with or without platform accounts.
- Service assignments.
- Individual working schedules.
- Availability management.
- Permission-based operational access.

#### Service Management

- Service catalog.
- Service pricing.
- Service duration.
- Professional assignments.
- Historical price and duration snapshots.

#### Appointment Management

- Appointment creation and management.
- Calendar-based scheduling.
- Professional availability.
- Working hours and exceptions.
- Conflict detection.
- Customer scheduling restrictions.
- Appointment status management.
- Organization-specific timezone handling.

#### Payments

- Multiple payment methods.
- Partial payments.
- Multiple payment transactions.
- Refund management.
- Payment history.
- Financial status tracking.
- Immutable payment movement records.
- Monetary calculations using integer minor units.

#### Notifications

- Appointment-related notifications.
- Configurable notification preferences.
- Email templates.
- Scheduled reminders.
- Notification history.
- Transactional outbox.
- Retry and idempotency mechanisms.
- Webhook processing.

---

## Current Development

The platform is currently progressing through Sprints 9–11, expanding its operational capabilities beyond individual business modules.

These features are being implemented, tested and prepared for integration into the main development branch.

### Centralized Financial Management

- Organization-level financial management.
- Revenue and expense tracking.
- Financial categories.
- Transaction history.
- Module-based filtering.
- Financial exports.
- Reconciliation with operational payment records.
- Prevention of duplicate financial movements.

### Business Analytics and Reporting

- Financial performance indicators.
- Revenue and expense comparisons.
- Operational statistics.
- Professional performance.
- Service performance.
- Customer activity.
- Appointment analytics.
- Reporting by selected periods and business modules.

### Public Booking System

A customer-facing booking experience that does not require an internal platform account.

Current implementation and validation include:

- Public organization booking pages.
- Service and professional selection.
- Real-time availability validation.
- Automatic and manual confirmation modes.
- Configurable booking policies.
- Booking limits.
- Multi-service reservations.
- Multiple professionals within a reservation.
- Sequential service scheduling.
- Partial and complete cancellations.
- Partial and complete rescheduling.
- Persistent reservation expiration.
- No-show management.
- Phone and email verification flows.
- Secure booking management links.
- Booking access recovery.
- Organization branding and customization.

External verification providers are currently represented by development and testing adapters. Production activation requires the configuration and validation of real providers.

---

## Future Business Modules

| Module | Status |
|---|---|
| Developer | Implemented — further expansion planned |
| Barber | Implemented — additional capabilities under validation |
| Hairdresser | Planned |
| Dentist | Planned |
| Personal Trainer | Planned |
| Additional Industries | Future expansion |

The platform is designed to reuse authentication, organizations, permissions, scheduling, financial management and communication infrastructure while preserving industry-specific business rules.

---

## Engineering Highlights

### Multi-Tenant Data Isolation

Business data is associated with its corresponding organization, with authorization checks designed to prevent unauthorized cross-organization access.

### Transactional Business Operations

Database transactions and concurrency controls are used in critical operations such as scheduling, payment processing and reservation management.

### Scheduling Conflict Prevention

The scheduling engine considers professional availability, service duration, existing appointments, customer conflicts, working hours and scheduling exceptions.

### Financial Data Integrity

Financial operations use integer monetary values, historical snapshots and immutable transaction records to improve consistency and prevent unintended modifications.

### Reliable Notification Processing

The notification architecture uses persistent processing, retries, idempotency and webhook handling to improve delivery reliability.

### Extensible Provider Architecture

External service integrations are designed around replaceable contracts and adapters, reducing coupling between business logic and third-party providers.

### Incremental Database Evolution

Database schema changes are managed through TypeORM migrations rather than automatic production schema synchronization.

### Separation of Concerns

The application follows modular architecture principles, separating controllers, services, entities, validation, authorization and presentation layers.

---

## Repository Structure

```text
SAAS-Platform/
│
├── apps/
│   ├── api/
│   │   ├── src/
│   │   └── test/
│   │
│   └── web/
│       ├── src/
│       └── public/
│
├── docs/
├── artifacts/
├── .github/
│   └── workflows/
│
├── package.json
├── package-lock.json
└── README.md
```

### Backend

The NestJS backend is responsible for:

- REST API endpoints.
- Authentication.
- Authorization.
- Business rules.
- Database persistence.
- Transactions.
- Notifications.
- External service contracts.

### Frontend

The Next.js frontend is responsible for:

- User interfaces.
- Responsive layouts.
- Workspace navigation.
- Administrative dashboards.
- Forms and validation feedback.
- API communication.
- Public-facing business pages.

---

## Testing and Quality Assurance

The project uses automated testing to validate business rules, security boundaries and application behavior.

### Testing Strategy

- Backend unit tests.
- Frontend unit tests.
- End-to-end API tests.
- Authentication and authorization tests.
- Organization isolation tests.
- Database migration tests.
- Scheduling conflict tests.
- Financial integrity tests.
- Concurrency tests.
- Browser-based validation.
- Responsive interface validation.
- Accessibility checks.

### Latest Reported Development Results

| Test Category | Result |
|---|---|
| Backend Unit Tests | 114 passed |
| Frontend Unit Tests | 62 passed |
| Total Unit Tests | 176 passed |
| Backend Lint | Passed |
| Frontend Lint | Passed |
| TypeScript Type Checking | Passed |
| Backend Build | Passed |
| Frontend Build | Passed |
| Workspace Formatting | Passed |
| Final E2E Validation | Pending |
| Final Browser Validation | Pending |

These results refer to the latest reported Sprint 11 development snapshot. The final integration and acceptance process is ongoing.

---

## Continuous Integration

GitHub Actions is used to support automated quality checks.

The CI workflow includes checks for:

- Dependency installation.
- Code linting.
- TypeScript validation.
- Unit tests.
- End-to-end tests.
- Application builds.
- Code formatting.
- Dependency security auditing.
- Secret detection.

The objective is to identify regressions before changes are integrated into the development branch.

---

## Getting Started

### Prerequisites

- Node.js 24
- npm
- Docker Desktop
- Git

### Clone the Repository

```bash
git clone https://github.com/lucashenrique1908/SAAS-Platform.git
cd SAAS-Platform
```

### Install Dependencies

```bash
npm ci
```

### Configure Environment Variables

Configure the environment variables required by the API, frontend, PostgreSQL and authentication services according to the repository documentation.

Development and testing environments must use separate database configurations.

Never commit credentials or environment secrets.

### Start PostgreSQL

```bash
docker compose up -d postgres
```

### Start the Backend

```bash
npm run start:dev --workspace=apps/api
```

### Start the Frontend

In a separate terminal:

```bash
npm run dev --workspace=apps/web
```

### Local Development

| Service | Default Address |
|---|---|
| Frontend | http://localhost:3000 |
| Backend | http://localhost:3001 |
| Development PostgreSQL | localhost:5432 |
| Testing PostgreSQL | localhost:5433 |

Ports may vary according to local configuration.

---

## Running Automated Checks

### Backend

```bash
npm run lint --workspace=apps/api
npm run typecheck --workspace=apps/api
npm run test --workspace=apps/api
npm run format:check --workspace=apps/api
npm run build --workspace=apps/api
```

### Frontend

```bash
npm run lint --workspace=apps/web
npm run typecheck --workspace=apps/web
npm run test --workspace=apps/web
npm run format:check --workspace=apps/web
npm run build --workspace=apps/web
```

### End-to-End Tests

```bash
docker compose up -d postgres-test
```

Configure the isolated testing environment before executing:

```bash
npm run test:e2e --workspace=apps/api -- --no-file-parallelism
```

E2E tests must only be executed against the dedicated testing database because the test suite performs database cleanup and migration operations.

---

## Development Methodology

The project follows an incremental, sprint-based development approach.

Each development cycle focuses on:

1. Business requirements.
2. Technical planning.
3. Architecture decisions.
4. Backend implementation.
5. Frontend implementation.
6. Automated testing.
7. Security and regression validation.
8. Technical documentation.
9. Git branch and Pull Request preparation.

Feature branches are used to isolate development work and support controlled integration.

---

## Development Roadmap

| Sprint | Focus | Status |
|---|---|---|
| Sprint 1 | Authentication and session management | Completed |
| Sprint 2 | Organizations and workspaces | Completed |
| Sprint 3 | Developer module | Completed |
| Sprint 4 | Barber module foundations | Completed |
| Sprint 5 | Services, appointments and business rules | Completed |
| Sprint 6 | Scheduling improvements and conflict prevention | Completed |
| Sprint 7 | Notifications and communication | Completed |
| Sprint 8 | Payments and refunds | Completed |
| Sprint 9 | Centralized financial management | Integration pending |
| Sprint 10 | Business analytics and reporting | Integration pending |
| Sprint 11 | Public booking and customer verification | Development and validation |

### Upcoming Development

- Developer module expansion.
- Hairdresser module.
- Dentist module.
- Additional business modules.
- External provider evaluation and integration.
- SaaS subscription and billing infrastructure.
- Advanced security and privacy auditing.
- GDPR compliance preparation.
- Performance and load testing.
- Production infrastructure.
- Monitoring and observability.
- Backup and disaster recovery strategies.
- Global integration and regression testing.

---

## Technical Documentation

Detailed engineering documentation is maintained in the `docs/` directory.

Documentation covers:

- Sprint requirements.
- Architecture decisions.
- Business rules.
- Database migrations.
- API contracts.
- Security considerations.
- Testing results.
- Architecture audits.
- Integration strategies.
- External provider readiness.
- Future development backlog.

Visual validation artifacts are maintained separately when available.

---

## Skills Demonstrated

This project provides practical experience with:

- Full-stack application development.
- React and Next.js.
- TypeScript.
- REST API development.
- NestJS modular architecture.
- Relational database design.
- PostgreSQL.
- ORM and database migrations.
- Authentication and authorization.
- Multi-tenant application architecture.
- Business logic implementation.
- Transaction management.
- Concurrency control.
- Automated testing.
- Docker-based development environments.
- CI/CD fundamentals.
- Git workflows.
- Technical documentation.
- Software architecture and product planning.

---

## Project Status

**Active Development**

This project is being developed as a long-term software engineering initiative, with an emphasis on practical business requirements, architectural evolution and software quality.

The platform is not currently considered production-ready.

---

## Author

**Lucas Henrique**

Junior Front-End Developer | Full-Stack Development in Progress

Passionate about building responsive web applications, scalable software solutions and practical digital products.

- [GitHub](https://github.com/lucashenrique1908)
- [Portfolio](https://lucashenrique1908.github.io/myPortf-lio/)

---

*Building a modular platform that transforms complex business requirements into maintainable software solutions.*
