# Listing data dictionary (Phase 6)

The tables below are generated from the catalog (`node scripts/generate-listing-sql.mts --dict`); the same catalog drives the Zod schemas and the database CHECK constraints, so the three can't drift apart.

Conventions:

- **Unanswered** = `null` in the API (every key is always present in the owner view) and `NULL` / an empty array / no rows in the database. It is never read as a negative: no amenities listed ≠ "has none".
- **Money** is integer paise, whole rupees only. **Dates** are `YYYY-MM-DD` calendar dates in India time.
- **Required** says when a value must be present: _Always_, at _Submit_ (the database enforces it for pending, active and paused listings — D58), or _Optional_.
- **Public** = shown in the member view (D60) when the listing is active. Every field below is public except `providerRole`'s raw code (shown as a label), `locality_key` and the lifecycle columns.
- Address, coordinates, gender, religion, caste, diet and marital status are **not collected** (D56, D70).

## Listing details

| Field                                | Meaning                                       | Allowed values                                                                                                                                                    | Required                 |
| ------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `listingType` / `listing_type`       | Listing type                                  | `PRIVATE_ROOM` (Private room), `SHARED_ROOM` (Shared room), `ENTIRE_FLAT` (Entire flat or house)                                                                  | Always (set at creation) |
| `providerRole` / `provider_role`     | How the provider is connected to the place    | `OWNER` (I own this place), `AUTHORIZED_REPRESENTATIVE` (I'm authorised by the owner to list it), `CURRENT_OCCUPANT` (I live here and I'm looking for a flatmate) | Submit                   |
| `title`                              | Title                                         | Text, 10–80 chars, one line, no contact details                                                                                                                   | Submit                   |
| `description`                        | Short description                             | Text, 30–1500 chars, no contact details                                                                                                                           | Submit                   |
| `region`                             | State or union territory                      | Region slug (same list as housing preferences)                                                                                                                    | Submit                   |
| `city`                               | City                                          | Letters, 2–60 chars                                                                                                                                               | Submit                   |
| `locality` (+ `locality_key`)        | Locality or neighbourhood                     | Area name, 2–60 chars, no house numbers or PIN codes                                                                                                              | Submit                   |
| `landmark`                           | Nearby landmark                               | Public place name, 2–80 chars                                                                                                                                     | Optional                 |
| `rentMinor` / `rent_minor`           | Monthly rent                                  | Paise, whole rupees, > 0 on submit                                                                                                                                | Submit                   |
| `rentBasis` / `rent_basis`           | Per person or total                           | `PER_PERSON` (Per person), `TOTAL` (Total for the whole place); rooms are always `PER_PERSON`                                                                     | Submit                   |
| `paymentFrequency`                   | How often rent is paid                        | `MONTHLY` (Monthly), `QUARTERLY` (Every 3 months)                                                                                                                 | Default `MONTHLY`        |
| `rentNegotiable`                     | Rent negotiable                               | Boolean                                                                                                                                                           | Default false            |
| `depositMinor`                       | Security deposit                              | Paise, ≥ 0 (0 = none), ≤ 24× rent                                                                                                                                 | Submit                   |
| `maintenance` (+ `maintenanceMinor`) | Maintenance                                   | `INCLUDED` (Included in the rent), `SEPARATE` (Charged separately), `NONE` (No maintenance charge); amount > 0 only when `SEPARATE`                               | Submit                   |
| `utilities`                          | Utilities                                     | `INCLUDED` (Included in the rent), `PARTLY_INCLUDED` (Some are included), `SEPARATE` (Paid separately)                                                            | Submit                   |
| `brokerageMinor`                     | Brokerage                                     | Paise > 0, or null = no brokerage                                                                                                                                 | Optional                 |
| `oneTimeChargesMinor`                | Other one-time charges                        | Paise > 0, or null = none                                                                                                                                         | Optional                 |
| `propertyType`                       | Type of building                              | `APARTMENT` (Apartment or flat), `INDEPENDENT_HOUSE` (Independent house)                                                                                          | Submit                   |
| `furnishing`                         | Furnishing                                    | `FURNISHED` (Furnished), `SEMI_FURNISHED` (Semi-furnished), `UNFURNISHED` (Unfurnished)                                                                           | Submit                   |
| `bedrooms` / `bathrooms`             | In the whole place                            | 1–10                                                                                                                                                              | Submit                   |
| `floor`                              | Floor                                         | 0 (ground) – 80                                                                                                                                                   | Optional                 |
| `maxOccupants`                       | People the whole place can house              | 1–20                                                                                                                                                              | Submit                   |
| `currentOccupants`                   | People living there now (rooms only)          | 0–19; + spaces available ≤ max                                                                                                                                    | Submit (rooms)           |
| `availableRooms`                     | Rooms available (private room only)           | 1 … bedrooms                                                                                                                                                      | Submit (private room)    |
| `roomCapacity`                       | People sharing the bedroom (shared room only) | 2–6, ≤ max occupants                                                                                                                                              | Submit (shared room)     |
| `availableBeds`                      | Beds available (shared room only)             | 1 … room capacity                                                                                                                                                 | Submit (shared room)     |
| `amenities`                          | Amenities the place has                       | Codes from the amenity catalog below (rows in `listing_amenities`)                                                                                                | Optional                 |
| `suitableFor`                        | Good fit for                                  | `STUDENTS` (Students), `WORKING_PROFESSIONALS` (Working professionals)                                                                                            | Optional                 |
| `rules`                              | House rules (published only when set)         | See the rules table (rows in `listing_rules`)                                                                                                                     | Optional                 |
| `availability` (+ `availableFrom`)   | When it's available                           | `IMMEDIATE` (Available now), `FROM_DATE` (From a date); date required for `FROM_DATE`, not in the past on submit, within 365 days                                 | Submit                   |
| `minimumStayMonths`                  | Minimum stay                                  | 0–24 months (0 = none), ≤ ideal stay                                                                                                                              | Optional                 |
| `leaseDuration`                      | Ideal stay length                             | Same codes as housing preferences: `LT_1M`, `M1_3`, `M3_6`, `M6_12`, `GT_12M`, `FLEXIBLE`                                                                         | Optional                 |
| `noticePeriodDays`                   | Notice period                                 | `0` (No notice needed), `15` (15 days), `30` (1 month), `60` (2 months)                                                                                           | Optional                 |

### House rules

| Rule key       | Question      | Values                                                                                                                                       |
| -------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `smoking`      | Smoking       | `NOT_ALLOWED` (No smoking), `OUTSIDE_ONLY` (Outside or on the balcony only), `ALLOWED` (Smoking is fine)                                     |
| `alcohol`      | Alcohol       | `NOT_ALLOWED` (No alcohol at home), `OCCASIONAL` (Occasional drinks are fine), `ALLOWED` (Alcohol is fine)                                   |
| `pets`         | Pets          | `NOT_ALLOWED` (No pets), `DISCUSS` (Ask first), `ALLOWED` (Pets welcome)                                                                     |
| `guests`       | Guests        | `DAY_ONLY` (Day visits only), `OVERNIGHT_WITH_NOTICE` (Overnight guests with notice), `WELCOME` (Guests are welcome)                         |
| `cooking`      | Cooking       | `FULL` (Cook freely in the kitchen), `LIGHT` (Light cooking only), `NONE` (No cooking at home)                                               |
| `quietHours`   | Quiet hours   | `FROM_10PM` (From 10 pm), `FROM_11PM` (From 11 pm), `FROM_MIDNIGHT` (From midnight), `NONE` (No fixed quiet hours)                           |
| `sharedSpaces` | Shared spaces | `CLEAN_AFTER_USE` (Everyone cleans up after themselves), `ROTA` (A shared cleaning rota), `HOUSEKEEPING` (Housekeeping cleans shared spaces) |

### Listing amenities

`WIFI`, `WATER_SUPPLY`, `POWER_BACKUP`, `GEYSER`, `KITCHEN`, `WASHING_MACHINE`, `REFRIGERATOR`, `WATER_PURIFIER`, `BED`, `WARDROBE`, `STUDY_TABLE`, `AIR_CONDITIONING`, `ATTACHED_BATHROOM`, `BALCONY`, `LIFT`, `PARKING`, `SECURITY`, `CCTV`, `GYM`, `HOUSEKEEPING`, `COMMON_LOUNGE`, `NEAR_PUBLIC_TRANSPORT`

### Photo categories

`BEDROOM` (Bedroom), `LIVING_ROOM` (Living room), `KITCHEN` (Kitchen), `BATHROOM` (Bathroom), `BALCONY` (Balcony), `EXTERIOR` (Building), `OTHER` (Other)

## Lifecycle columns (owner view only; never public)

| Column                                                         | Meaning                                                                     |
| -------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `status`                                                       | `DRAFT`, `PENDING_REVIEW`, `ACTIVE`, `PAUSED`, `REJECTED`, `ARCHIVED` (D58) |
| `version`                                                      | Optimistic-concurrency counter, +1 on every write                           |
| `authority_confirmed_at`                                       | When the owner confirmed they may list the place (D65)                      |
| `submitted_at`                                                 | First submission; drafts with a value can no longer be hard-deleted (D62)   |
| `published_at`                                                 | First approval; required while active or paused                             |
| `paused_at`, `archived_at`, `rejected_at`, `status_changed_at` | Lifecycle timestamps                                                        |
| `rejection_reason`                                             | Moderator's note, shown to the owner only (≤ 500 chars)                     |
| `availability_confirmed_at`                                    | Last time the owner confirmed it's still available (KB §8)                  |

`listing_status_changes` keeps every transition (`from_status`, `to_status`, `actor` = `OWNER` / `MODERATOR` / `SYSTEM`, optional `reason`, time). `listing_photos` holds `position` (0 = cover), `category`, `storage_key`, `content_type`, `width`, `height`, `byte_size` and `moderation_status` (`PENDING` / `APPROVED` / `REJECTED`).

## How later phases may use these fields

Guidance only.

- **Discovery (Phase 7):** filter active listings by `region`/`city`/`locality_key` (indexed with `status`), `listing_type` vs. the seeker's accommodation types, rent normalized by `rent_basis` and occupancy, availability vs. move-in, `minimum_stay_months` / `lease_duration` vs. the seeker's stay length, amenities vs. amenity wishes. Treat a past "available from" date as "now".
- **Compatibility (Phase 8):** house rules (smoking, guests, quiet hours, …) are statements about the home and can be compared with lifestyle answers; they are not personal data of the provider.
- **Inquiries (Phase 9):** only `ACTIVE` listings should accept inquiries.
