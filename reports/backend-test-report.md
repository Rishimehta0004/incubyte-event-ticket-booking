# Backend Test Report

**Run date:** 2026-12-12
**Runtime:** Node.js 20.19+ / PostgreSQL 18.1
**Test runner:** Vitest 4.1.12 with V8 coverage

## Result

```text
Test Files  2 passed (2)
Tests       28 passed (28)
```

## Coverage

| Metric | Result |
| --- | ---: |
| Statements | 87.23% (205/235) |
| Branches | 75.78% (97/128) |
| Functions | 95.12% (39/41) |
| Lines | 87.66% (199/227) |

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

The test setup creates the schema and truncates its tables between tests. Never use a production or valuable database as `TEST_DATABASE_URL`.
