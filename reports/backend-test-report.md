# Backend Test Report

**Run date:** 2026-12-12
**Runtime:** Node.js 20.19+ / PostgreSQL 18.1
**Test runner:** Vitest 4.1.12 with V8 coverage

## Result

```text
Test Files  3 passed (3)
Tests       34 passed (34)
```

## Coverage

| Metric | Result |
| --- | ---: |
| Statements | 87.55% (218/249) |
| Branches | 76.47% (104/136) |
| Functions | 95.45% (42/44) |
| Lines | 87.96% (212/241) |

Coverage is not a substitute for review; the suite focuses on the booking rules, authorization, database integrity, and concurrency cases specified in the assessment.

## Additional checks

| Command | Result |
| --- | --- |
| `npm run build` | Passed; backend TypeScript and frontend production build |
| `npm run lint` | Passed |
| `npm audit` | 0 vulnerabilities |

## Reproduce

Provide a disposable PostgreSQL database through `TEST_DATABASE_URL`, then run:

```bash
npm run test:coverage --workspace backend
npm run build
npm run lint
npm audit
```

The test setup creates the schema and truncates its tables between tests. It always selects `TEST_DATABASE_URL` and refuses to run if it resolves to the same database as `DATABASE_URL`. Never use a production or valuable database as `TEST_DATABASE_URL`.
