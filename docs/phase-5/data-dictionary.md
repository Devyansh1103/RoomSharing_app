# Housing preferences data dictionary (Phase 5)

Generated from the catalog [`src/lib/housing/catalog.ts`](../../src/lib/housing/catalog.ts) with `node scripts/generate-housing-sql.mts --dict`. The same catalog generates the validation rules and the database CHECK constraints. **Regenerate after catalog changes.**

**Preferences describe what a person wants, never what a property has.** Listings (Phase 6) are a separate entity.

## Conventions

| Topic           | Rule                                                                                                                                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Situation       | `SEEKING_PLACE` (looking for a place) or `HAVE_PLACE` (has a place, wants a flatmate). Fields apply per situation. Sending a value for a field that doesn't apply → 400. Changing the situation clears fields that no longer apply.                                                             |
| Unanswered      | `null` in the API (all 19 keys always present in owner responses). DB: `NULL`, an empty array, or no relation rows. **Never a negative preference**: e.g. no amenities ≠ "wants none".                                                                                                          |
| "No preference" | Explicit answers where offered (`NO_PREFERENCE` options, amenities `noPreference: true`, lease `FLEXIBLE`). They are answers, not gaps, and are never read as negatives.                                                                                                                        |
| Money           | Integer **paise** (TRD §6), whole rupees only (multiples of 100), ≥ 0. Monthly cap ₹10,00,000; deposit cap ₹50,00,000. Currency from `src/config/market.ts` (INR), stored per record.                                                                                                           |
| Rent basis      | `PER_PERSON` (my share) or `TOTAL` (whole rent), as KB §8 requires. For `HAVE_PLACE` it is always `PER_PERSON` (the flatmate's share).                                                                                                                                                          |
| Dates           | `YYYY-MM-DD` calendar dates in the market time zone (IST). The earliest date can't be in the past (when saved); the latest ≥ earliest; at most 2 years ahead. `IMMEDIATE`/`FLEXIBLE` carry no dates. No date is never read as "immediately".                                                    |
| Locations       | Country fixed by market config (`IN`). State/UT from a fixed list. City and localities are user-entered (PRD §16), area names only: house numbers, `#`, "flat/house/plot no." and 6-digit PIN codes are rejected. Up to 8 localities, unique case-insensitively. **No coordinates are stored.** |
| Visibility      | Per field: **On my profile** (`DISCOVERY`; shown only while the profile is Discoverable) / **Matches only** (`MATCHES`; nobody yet) / **Only me** (`PRIVATE`). Frozen at answer time. Accessibility needs are **locked** to Only me.                                                            |
| Importance      | `MUST_HAVE` / `IMPORTANT` / `NICE_TO_HAVE` / `FLEXIBLE` or `null`, on 10 fields, plus **per amenity**. Never shown to others. Not a score.                                                                                                                                                      |

## Fields

### Your situation

| Field     | Question                  | Allowed values                                                                                          | Applies to | Required     | Visibility                | Importance |
| --------- | ------------------------- | ------------------------------------------------------------------------------------------------------- | ---------- | ------------ | ------------------------- | ---------- |
| `context` | Which describes you best? | `SEEKING_PLACE` (I'm looking for a place), `HAVE_PLACE` (I have a place and I'm looking for a flatmate) | Both       | **Required** | Default **On my profile** | —          |

### Location

| Field          | Question                                                        | Allowed values                                                                                                                       | Applies to      | Required     | Visibility                | Importance |
| -------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------- | ------------ | ------------------------- | ---------- |
| `location`     | Where do you want to live? / _Where is your place? (area only)_ | `{ "region": slug, "city": text, "localities": text[] (0–8, unique) }`. DB: `region`, `city`, rows in `housing_preferred_localities` | Both            | **Required** | Default **On my profile** | Yes        |
| `landmark`     | Somewhere you'd like to be near                                 | Text, 2–80 chars, area/place names only (no house numbers or PIN codes)                                                              | Seeking a place | Optional     | Default **Only me**       | —          |
| `maxCommuteKm` | Maximum distance from that place (km)                           | Whole number, 1–50                                                                                                                   | Seeking a place | Optional     | Default **Only me**       | Yes        |

### Budget and rent

| Field               | Question                                                                    | Allowed values                    | Applies to                                | Required              | Visibility               | Importance |
| ------------------- | --------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------- | --------------------- | ------------------------ | ---------- |
| `rent`              | Monthly rent budget / _Rent share you'd expect from a flatmate (per month)_ | `{ "min": paise                   | null, "max": paise, "basis": "PER_PERSON" | "TOTAL" }`, min ≤ max | Both                     | Optional   | Default **Matches only** | Yes |
| `maxDeposit`        | Maximum security deposit you can pay / _Deposit you'd ask a flatmate for_   | Integer paise (whole rupees), ≥ 0 | Both                                      | Optional              | Default **Matches only** | Yes        |
| `maintenanceBudget` | Monthly maintenance you can pay                                             | Integer paise (whole rupees), ≥ 0 | Seeking a place                           | Optional              | Default **Only me**      | —          |
| `utilityBudget`     | Monthly utilities budget (electricity, water, internet)                     | Integer paise (whole rupees), ≥ 0 | Seeking a place                           | Optional              | Default **Only me**      | —          |

### Accommodation type

| Field                | Question                                         | Allowed values                                                                                                                                                                             | Applies to      | Required | Visibility                | Importance |
| -------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | -------- | ------------------------- | ---------- |
| `accommodationTypes` | Which types of accommodation would you consider? | `PRIVATE_ROOM` (Private room in a shared flat), `SHARED_ROOM` (Shared room), `ENTIRE_FLAT` (Entire flat or apartment), `STUDIO` (Studio apartment), `PG` (Paying guest (PG)) — one or more | Seeking a place | Optional | Default **On my profile** | Yes        |
| `spaceOffered`       | What would your flatmate get?                    | `PRIVATE_ROOM` (Their own room), `SHARED_ROOM` (A shared room)                                                                                                                             | Has a place     | Optional | Default **On my profile** | —          |

### Room and property

| Field           | Question             | Allowed values                                                                                                                                    | Applies to      | Required | Visibility               | Importance |
| --------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------- | ------------------------ | ---------- |
| `propertyTypes` | Type of building     | `APARTMENT` (Apartment or flat), `INDEPENDENT_HOUSE` (Independent house), `NO_PREFERENCE` (No preference; exclusive) — one or more                | Seeking a place | Optional | Default **Matches only** | Yes        |
| `occupancy`     | Sharing your room    | `SINGLE` (Just me in the room), `SHARING_OK` (Happy to share a room), `NO_PREFERENCE` (No preference)                                             | Seeking a place | Optional | Default **Matches only** | Yes        |
| `minBedrooms`   | Bedrooms (at least)  | Whole number, 1–6                                                                                                                                 | Seeking a place | Optional | Default **Matches only** | —          |
| `minBathrooms`  | Bathrooms (at least) | Whole number, 1–5                                                                                                                                 | Seeking a place | Optional | Default **Matches only** | —          |
| `furnishing`    | Furnishing           | `FURNISHED` (Furnished), `SEMI_FURNISHED` (Semi-furnished), `UNFURNISHED` (Unfurnished), `NO_PREFERENCE` (No preference; exclusive) — one or more | Seeking a place | Optional | Default **Matches only** | Yes        |

### Amenities and facilities

| Field       | Question             | Allowed values                                                            | Applies to                                           | Required        | Visibility | Importance               |
| ----------- | -------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------- | --------------- | ---------- | ------------------------ |
| `amenities` | Amenities you'd like | `{ "noPreference": bool, "items": [{ "amenity": code, "importance": level | null }] }`. DB rows in `housing_amenity_preferences` | Seeking a place | Optional   | Default **Matches only** | Per amenity |

### Move-in and lease

| Field           | Question                                                                      | Allowed values                                                                                                                                                      | Applies to  | Required                             | Visibility                | Importance |
| --------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------ | ------------------------- | ---------- |
| `moveIn`        | When would you like to move in? / _When should your flatmate move in?_        | `{ "mode": "IMMEDIATE"                                                                                                                                              | "FROM_DATE" | "FLEXIBLE", "earliest": "YYYY-MM-DD" | null, "latest": … }`      | Both       | Optional | Default **On my profile** | Yes |
| `leaseDuration` | How long do you plan to stay? / _How long should your flatmate plan to stay?_ | `LT_1M` (Less than 1 month), `M1_3` (1–3 months), `M3_6` (3–6 months), `M6_12` (6–12 months), `GT_12M` (More than 12 months), `FLEXIBLE` (Flexible / no preference) | Both        | Optional                             | Default **On my profile** | Yes        |

### Additional requirements

| Field                                    | Question            | Allowed values                                                                                                                                                                                             | Applies to | Required | Visibility           | Importance |
| ---------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------- | -------------------- | ---------- |
| `accessibilityNeeds` (sensitive, health) | Accessibility needs | `STEP_FREE` (Step-free entrance), `LIFT_ACCESS` (Lift access), `GROUND_FLOOR` (Ground-floor room), `ACCESSIBLE_BATHROOM` (Accessible bathroom), `DISCUSS` (Something else — I'll discuss it) — one or more | Both       | Optional | **Only me (locked)** | —          |

### Amenity catalog

- **Essentials:** `WIFI` (Wi-Fi), `WATER_SUPPLY` (Reliable water supply), `POWER_BACKUP` (Power backup), `GEYSER` (Geyser / hot water), `KITCHEN` (Kitchen access), `WASHING_MACHINE` (Washing machine), `REFRIGERATOR` (Refrigerator), `WATER_PURIFIER` (Water purifier)
- **In the room:** `BED` (Bed), `WARDROBE` (Wardrobe), `STUDY_TABLE` (Study table), `AIR_CONDITIONING` (Air conditioning), `ATTACHED_BATHROOM` (Attached bathroom), `BALCONY` (Balcony)
- **Building:** `LIFT` (Lift), `PARKING` (Parking), `SECURITY` (Security staff), `CCTV` (CCTV in common areas), `GYM` (Gym), `HOUSEKEEPING` (Housekeeping), `COMMON_LOUNGE` (Common lounge)
- **House rules and surroundings:** `PETS_ALLOWED` (Pets allowed), `NEAR_PUBLIC_TRANSPORT` (Near public transport)

`GEYSER` was added in Phase 6 (migration `20261206000000_listings`, decision D63). `PETS_ALLOWED` is a preference only: listings state pets through the house rule instead.

### Regions

`andaman-nicobar`, `andhra-pradesh`, `arunachal-pradesh`, `assam`, `bihar`, `chandigarh`, `chhattisgarh`, `dadra-nagar-haveli-daman-diu`, `delhi`, `goa`, `gujarat`, `haryana`, `himachal-pradesh`, `jammu-kashmir`, `jharkhand`, `karnataka`, `kerala`, `ladakh`, `lakshadweep`, `madhya-pradesh`, `maharashtra`, `manipur`, `meghalaya`, `mizoram`, `nagaland`, `odisha`, `puducherry`, `punjab`, `rajasthan`, `sikkim`, `tamil-nadu`, `telangana`, `tripura`, `uttar-pradesh`, `uttarakhand`, `west-bengal` (app-defined slugs for India's states and union territories).

## How future phases may consume each field

Guidance only; **nothing here computes a score.**

- **Discovery (Phase 7)** can filter or rank by:
  - `location.city`/`region` and the locality name keys (`housing_preferred_localities.name_key` is indexed);
  - `accommodationTypes` vs. a listing's type;
  - the rent interval vs. listing rent, **normalized by `basis`** (per person vs. total, using the listing's occupancy);
  - `moveIn` vs. listing availability;
  - `leaseDuration` vs. the listing's minimum stay.
- **Matching (Phase 8):**
  - budget overlap (25%) and location overlap (25%) as in KB §10;
  - `MUST_HAVE` fields may act as hard filters only if product policy allows;
  - unanswered and "no preference" values are neutral, renormalizing weights and reducing confidence (KB §10/§16).
- **Listings (Phase 6)** should reuse `AMENITIES` and the accommodation-type vocabulary. Amenities there mean "the property has it"; here they mean "I'd like it".
- **Private fields** (`landmark`, `maxCommuteKm`, maintenance/utility budgets, `accessibilityNeeds`) may only be used inside the matching engine, never in explanations shown to someone else.
