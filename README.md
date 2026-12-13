# Gather — Event Ticket Booking

A full-stack event discovery and ticket booking system built for the Incubyte Event Ticket Booking assessment. Users can find and book upcoming events, manage their bookings, and cancel eligible tickets. Administrators can create, update, and remove events and add seats.

## What is included

- **React, TypeScript, Tailwind CSS, and Vite** single-page application with responsive event discovery, filters, booking and cancellation flows, and an admin studio.
- **Node.js, TypeScript, Express, and PostgreSQL** REST API with registration, login, signed JWTs, role checks, event search, and booking management.
- **PostgreSQL persistence** for accounts, events, and booking history. Event codes are unique regardless of letter case.
- **Transactional seat handling:** booking locks the event row and validates the date and inventory before changing seats; cancellation locks the booking and event and returns seats in the same transaction. Concurrent requests cannot oversell the remaining inventory.
- **Focused unit and PostgreSQL-backed API tests**, production builds, lint checks, and a dependency audit.

## Requirements covered

| Assessment requirement | Implementation |
| --- | --- |
| Register and log in | `POST /api/auth/register`, `POST /api/auth/login` |
| Admin event create/update/delete | Protected `POST`, `PUT`, and `DELETE /api/events` routes; admin accounts are provisioned through the seed command |
| Upcoming event list and search | Protected `GET /api/events` and `GET /api/events/search` |
| Book tickets and decrement seats | `POST /api/events/:id/book`, transactional and concurrency-safe |
| Add seats | Admin-only `POST /api/events/:id/add-seats` |
| View own bookings | `GET /api/bookings/me` |
| Cancel own booking before event starts | `POST /api/bookings/:id/cancel`; duplicate, unauthorized, and late cancellations are rejected |
| Frontend registration/login, event filters, booking, my bookings, admin tools | React SPA in `frontend/` |
| Persistent database | PostgreSQL schema in `backend/sql/schema.sql` |

Search accepts optional `name`, `venue`, `category`, `from`, `to`, `minPrice`, and `maxPrice` query parameters. Date filters should be ISO-8601 timestamps.

## Tech choices

- **PostgreSQL** provides durable storage and row-level locking for correct seat inventory under concurrent booking requests.
- **SQL migrations/schema** are kept explicit and small so the important uniqueness, foreign-key, and inventory constraints are easy to review.
- **JWTs expire after two hours.** Public registration always creates a regular user; admin access is granted only by the explicit seed command.
- **Money is calculated and stored as PostgreSQL `NUMERIC`**, and the booking total is a snapshot of the event price at booking time.

## Run locally

### Prerequisites

- Node.js 20.19+ (or a newer supported LTS release)
- PostgreSQL 15+ (or Docker with Docker Compose)

### 1. Configure PostgreSQL

Start a local PostgreSQL service, or use the included Compose service:

```bash
docker compose up -d --wait
```

The Compose service uses local-development-only credentials. Copy `.env.example` to `.env`, then set the database URLs to:

```dotenv
DATABASE_URL=postgresql://events:local-events-password@localhost:5432/event_ticket_booking
TEST_DATABASE_URL=postgresql://events:local-events-password@localhost:5432/event_ticket_booking_test
```

Create the test database once:

```bash
docker compose exec postgres createdb -U events event_ticket_booking_test
```

For a locally installed PostgreSQL instance that trusts your macOS user, the `.env.example` URLs work without the Docker credentials. Create the databases if they do not already exist:

```bash
createdb event_ticket_booking
createdb event_ticket_booking_test
```

Set `JWT_SECRET` in `.env` to a private, random value of at least 32 characters. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to the credentials for your local admin account; the password must be at least 12 characters. Do not commit `.env`.

### 2. Install, migrate, and provision an administrator

From the repository root:

```bash
npm install
npm run db:migrate --workspace backend
npm run db:seed-admin --workspace backend
```

The seed command creates or updates the admin account from the local `.env` values. It never gives admin privileges to a public registration.

For this local checkout, the ignored `.env` is configured with `admin@gather.test` / `local-admin-password-2026`. To reproduce the demo account elsewhere, set those values in your untracked `.env` before running the seed command. This is a throwaway local-only credential; use your own strong password and never reuse it on a deployed service.

### Optional demo events

Populate a few sample events, including an upcoming sold-out event and a past event:

```bash
npm run db:seed-demo --workspace backend
```

The seed is idempotent and only inserts missing event codes. The customer dashboard lists upcoming events; the admin-only **Event studio** shows the full inventory, including sold-out and ended events.

### 3. Start the application

```bash
npm run dev
```

- Frontend: <http://localhost:5173>
- API: <http://localhost:4000>
- Health check: <http://localhost:4000/api/health>

Set `VITE_API_URL` in `frontend/.env.local` if the API is hosted at a different URL. Set `FRONTEND_ORIGIN` in the root `.env` to the deployed frontend origin(s) when running outside local development.

## Optional live demo deployment

The deployment template uses a Vercel static frontend, a Render Node.js API, and a Neon PostgreSQL database. The API and database are configured for Singapore. The free demo has cold starts and provider quotas; Render's free web service can spin down after inactivity. This setup avoids Render's free PostgreSQL database, which expires after 30 days. See the current [Render free plan limits](https://render.com/docs/free) and [Neon Free plan quotas](https://neon.com/faqs/free-plan-limits-and-quotas).

1. Create a Neon project and copy its PostgreSQL connection string. Keep it private; do not put it in Git or in `VITE_API_URL`.
2. In Vercel, import this repository, set the project root to `frontend`, and deploy. Set `VITE_API_URL` to the Render API origin after the API is deployed. Vercel's [Vite deployment guide](https://vercel.com/docs/frameworks/frontend/vite) covers the project setup.
3. In Render, create a Blueprint from the repository root using [render.yaml](./render.yaml). Set `DATABASE_URL` to the Neon connection string and `FRONTEND_ORIGIN` to the Vercel site's exact origin in the service environment. Render generates `JWT_SECRET`; the Blueprint enables TLS for the database connection and runs the idempotent schema setup when the service starts.
4. Once both services are deployed, set Vercel's `VITE_API_URL` to the Render service origin and redeploy the frontend. To seed sample events, run `npm run db:seed-demo --workspace backend` from your local checkout with `DATABASE_URL` temporarily set to the Neon connection string and `DATABASE_SSL=true`. This avoids relying on Render Shell, which is not available on its free web-service plan. Keep the connection string in an ignored local environment file, never commit it, and remove it from that file when seeding is complete. The seed is idempotent and only inserts missing event codes.

The API is public and permits account registration, but this deployment does not seed an admin account. Do not reuse the local demo admin password or publish a live admin password; admin access allows event changes and deletion. The live demo is available at [Gather on Vercel](https://gather-event-ticket-booking.vercel.app), with the [Render API health check](https://incubyte-event-ticket-api.onrender.com/api/health). The live API can take a little time to wake up after inactivity on Render's free plan.

## Tests and quality checks

The integration test suite uses a separate PostgreSQL database configured by `TEST_DATABASE_URL`; it creates the schema and clears its tables between tests. The test bootstrap explicitly selects `TEST_DATABASE_URL` and refuses to run when it resolves to the same database as `DATABASE_URL`. **Never point `TEST_DATABASE_URL` at production or at a database containing data you need.**

```bash
npm test
npm run test:coverage --workspace backend
npm run build
npm run lint
npm audit
```

The test suite covers test-database isolation, authentication/authorization, duplicate event codes, input validation, filtered search, booking price snapshots, seat restoration, cancellation ownership/timing/idempotency, and concurrent attempts to book the last seat.

### Latest local verification

See [reports/backend-test-report.md](./reports/backend-test-report.md) for the recorded test and coverage run. Re-run the commands above after any changes before submitting.

## Screenshots

### Event discovery

![Gather event discovery and search](./docs/screenshots/01-event-discovery.png)

### Booking tickets

![Ticket booking confirmation dialog](./docs/screenshots/02-booking-modal.png)

### My tickets

![A user's confirmed booking and cancellation action](./docs/screenshots/03-my-tickets.png)

### Administrator event studio

![Admin event creation, seat management, and inventory](./docs/screenshots/04-event-studio.png)

## Git, TDD, and assessment submission checklist

- This folder is intended to be the **fresh assessment repository**, separate from the existing notes application. Initialize and publish this folder as its own repository; do not reuse the parent repository history.
- Keep commits small, descriptive, and honest about the actual test-first/red-green-refactor steps. The assessment requires the first commit to be after you received the assignment. AI-assisted commits need the co-author trailer required by the assessment.
- The supplied Copilot Chat transcript is in [prompts/copilot-vscode-chat-history.md](./prompts/copilot-vscode-chat-history.md). Local file paths and the local demo password were redacted as permitted by the brief. Confirm that it covers every Copilot session used for this assessment; add any other session exports in their original format before submission.
- Confirm screenshots, the test report, the public repository or verified Git bundle, setup instructions, and AI disclosure are present before sending the submission.

## My AI Usage

This assessment was developed with **GitHub Copilot's AI assistant in VS Code**. I used it to help scaffold the React/TypeScript workspace, draft the first business-rule and API tests, implement the REST endpoints and UI flows, and investigate failures during integration testing. I reviewed the generated changes against the assessment's requirements and iterated on the PostgreSQL transaction logic after a concurrent booking test exposed a SQL parameter type issue.

AI accelerated repetitive setup and helped surface edge cases, but its output still needed human review: the first API implementation had a database typing bug, and the app's correctness depends on understanding the transaction and access-control rules rather than accepting generated code without validation. I ran the tests, build, and lint checks locally and used the test failures to guide corrections. **Edit this section before submission so it accurately reflects your own review, decisions, and experience discussing the code.**

## Public evaluation references

- Incubyte's [TDD assessment guidance](https://incubyte.co/tdd-assessment/) says it evaluates readable, testable code and asks for visible, frequent TDD commits. That public page describes a String Calculator kata, not a weighted scorecard for this Event Ticket Booking PDF.
- Incubyte's [published hiring-process overview](https://blog.incubyte.co/blog/hiring-process/) describes the coding test as a signal for thought process and problem-solving, followed by technical discussion and live pairing. It does not publish a 100-point grading rubric for this assignment.

No public source can guarantee a score or interview selection. The goal here is to make the specified behavior work, make correctness easy to verify, and make the design decisions easy for you to explain.
