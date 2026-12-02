# Database (Phase 4)

Migration **`20261204000000_lifestyle`** ([SQL](../../prisma/migrations/20261204000000_lifestyle/migration.sql)) is **purely additive**: 2 enums, 2 tables, 1 unique index, 2 foreign keys and 42 CHECK constraints. No existing table is altered, and no data is touched.

## Design choice

**One typed row per profile, plus a small settings table** (decision D39):

- **`lifestyle_preferences`:** one row per profile, one **typed, nullable column per question** (38 questions, 40 columns because time ranges use two).
  - Each column is validated by a **CHECK constraint generated from the code catalog**, so invalid values can't be stored even by direct SQL.
  - `NULL` means unanswered.
  - Queries the matching engine will need are plain column predicates (`WHERE noise_tolerance = 'VERY_QUIET'`).
- **`lifestyle_answer_settings`:** one row per _answered_ question, holding its visibility and importance.

**Rejected alternatives:**

- **One JSON blob:** no database-level validation and awkward to query (the prompt asks to avoid it).
- **A table per question:** 38 tables for single values.
- **Generic key/value answers:** can't enforce per-question value sets.
- **Postgres enum types per question:** 38 enum types, and enum values can't be removed, so retiring an option would be hard.

`varchar` + CHECK keeps retirement a code change (a `retired` flag) and adding an option a one-line migration.

The row is keyed by **profile** (`profile_id`), like interests (D38): lifestyle data belongs to the profile and goes with it.

## Tables

### `lifestyle_preferences`

| Column                                   | Type                                           | Notes                                                                                        |
| ---------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `id`                                     | uuid PK                                        |                                                                                              |
| `profile_id`                             | uuid **UNIQUE** FK→profiles, ON DELETE CASCADE | One record per profile, enforced by the database. Deleted with the profile or account        |
| `version`                                | int, default 1, CHECK ≥ 1                      | Optimistic concurrency                                                                       |
| `created_at`, `updated_at`               | timestamptz(3)                                 |                                                                                              |
| 35 single-choice / expectation columns   | `varchar(32)` NULL                             | `CHECK (col IS NULL OR col IN (…catalog values…))`                                           |
| `pet_comfort`                            | `varchar(32)[]`, default `{}`                  | `CHECK (pet_comfort <@ ARRAY[…])`. Empty array = unanswered (Prisma can't store a NULL list) |
| `bedtime_from/_to`, `wake_time_from/_to` | `smallint` NULL                                | Minutes after midnight. `CHECK` both NULL, or both NOT NULL and within 0–1439                |

The full column list with allowed values is in the [data dictionary](data-dictionary.md).

### `lifestyle_answer_settings`

| Column         | Type                                   | Notes                                                                                         |
| -------------- | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| `lifestyle_id` | uuid FK→lifestyle_preferences, CASCADE | Composite PK with `question_key`: one setting per question                                    |
| `question_key` | varchar(40)                            | CHECK: a known question key                                                                   |
| `visibility`   | enum `AnswerVisibility`                | DISCOVERY / MATCHES / PRIVATE. CHECK: `petAllergy` must be PRIVATE                            |
| `importance`   | enum `PreferenceImportance` NULL       | MUST_HAVE / IMPORTANT / NICE_TO_HAVE / FLEXIBLE. CHECK: only on importance-eligible questions |
| `updated_at`   | timestamptz(3)                         |                                                                                               |

## Missing-value handling

| State                    | `lifestyle_preferences`                    | `lifestyle_answer_settings` | API                                                         |
| ------------------------ | ------------------------------------------ | --------------------------- | ----------------------------------------------------------- |
| Never answered / skipped | `NULL` (`{}` for multi, both times `NULL`) | no row                      | `null`; default setting shown                               |
| "Prefer not to say"      | `'PREFER_NOT_TO_SAY'`                      | row (visibility frozen)     | `"PREFER_NOT_TO_SAY"`; never shown publicly                 |
| Answered                 | value                                      | row                         | value                                                       |
| Retired option stored    | old value (still valid in the DB)          | row                         | `null` (asked again)                                        |
| No lifestyle record      | no row                                     | none                        | 404 `LIFESTYLE_NOT_FOUND`; profile completion item not done |

## Generation and maintenance

`node scripts/generate-lifestyle-sql.mts --prisma | --sql | --dict` prints:

- the Prisma answer columns;
- the CHECK statements;
- the data dictionary.

**To add a question or option:**

1. Edit the catalog.
2. Create a new migration with the Prisma diff plus the changed CHECK constraints (drop and re-add the affected constraint).
3. Regenerate the dictionary.

**To retire an option:** set `retired: true` in the catalog. No migration is needed.

## Integrity checks (tested against PostgreSQL 18.7)

- Direct SQL with an unknown value, an out-of-range time, a half range, or an unknown multi-select value is rejected.
- A public visibility on the health answer is rejected, and so is importance on a non-eligible question.
- A second row per profile is rejected (unique index; concurrent POSTs → one 201, two 409).
- Every option the catalog offers is accepted by the database (the test loops over all of them).
- Deleting an account cascades: profile → lifestyle row → settings rows.

**Bug found by the tests and fixed:** the first generated time-range CHECK accepted half a range. `from BETWEEN … AND to BETWEEN …` evaluates to NULL when `to` is NULL, and a NULL CHECK passes. The constraint now requires `IS NOT NULL` explicitly. The other phases' CHECKs were reviewed for the same pattern; theirs are all on NOT NULL columns.

## Rollback (fresh environments only; deletes lifestyle data)

```sql
DROP TABLE lifestyle_answer_settings, lifestyle_preferences;
DROP TYPE "PreferenceImportance", "AnswerVisibility";
DELETE FROM _prisma_migrations WHERE migration_name = '20261204000000_lifestyle';
```

In production, take a backup first (TRD §15).
