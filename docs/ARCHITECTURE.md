# Sleeve — System & Data Architecture (Phase 0)

## 1. Architectural Vision (Zero-Cost Today, SaaS-Ready Tomorrow)

**Sleeve** is an intelligent Spotify library & playlist organizer engineered around three constraints:
1. **Zero-Cost MVP Operation:** Static-first Next.js App Router UI, Supabase Free Tier Postgres + Auth + Realtime, and a **global shared `tracks_catalog`** so external enrichment lookups are paid at most once across all users.
2. **Spotify 2026 Compliance:** Zero LLM training or inference on Spotify track payloads; uses updated 2026 endpoints (`/v1/me/playlists`, `/v1/playlists/{id}/items`); never persists ephemeral signed Deezer MP3 URLs; stores encrypted Spotify OAuth tokens strictly server-side.
3. **2,000–20,000+ Track Scale:** Resumable cursor-based `sync_jobs`, `snapshot_id` delta skipping, composite Postgres indexes, and cooperative multi-user provider rate limiting (`api_rate_limits`).

---

## 2. Database Schema (`supabase/migrations/0001_initial_schema.sql`)

### 2.1 Security & Row Level Security (RLS)
Every table in `public` has RLS enabled from Day 1, using `(SELECT auth.uid())` to prevent per-row auth re-evaluation at scale:
- **`profiles`**: 1:1 with `auth.users`. Users can read/insert/update only their own row.
- **`spotify_tokens`**: RLS enabled with **zero** client policies (`anon`/`authenticated` have zero access). Encrypted tokens (`AES-256-GCM`) are written and read strictly via `SUPABASE_SERVICE_ROLE_KEY` in server routes/workers.
- **`playlists`**: Per-user playlists storing `snapshot_id`, statistical `centroid_json` & `variance_json`, `semantic_priors_json`, `dominant_scripts_json`, and `dominant_countries_json`.
- **`tracks_catalog`**: **Global shared cache** keyed by `spotify_track_id` and indexed by `isrc` and `(artist_norm, title_norm)`. Authenticated users have read-only access (`SELECT`); enrichment workers write via `service_role`. Stores **only `deezer_track_id`** (permanent ID), never expiring signed MP3 URLs.
- **`user_library_items`**: `bigint GENERATED ALWAYS AS IDENTITY` mapping `liked` and `playlist` memberships with partial unique indexes and composite indexes `(user_id, source_type, added_at DESC)`, `(playlist_id, position)`, and `(spotify_track_id, user_id)`.
- **`mutation_batches`**: Staged playlist edits with `snapshots_before_json` enabling deterministic batch commit and full Undo.
- **`sync_jobs`**: Resumable background job queue (`cursor_offset`, `queue_position`, `heartbeat_at`).
- **`api_rate_limits`**: Cooperative global semaphore (`spotify`, `deezer`, `musicbrainz`, `lastfm`, `reccobeats`, `wikidata`) preventing upstream 429 storms when concurrent users sync at once.

---

## 3. Modular `src/core/` Domain Contracts

| Domain | Path | Responsibility |
|---|---|---|
| **Spotify Adapter** | `src/core/spotify/` | Single adapter for 2026 Spotify endpoints (`/v1/me/playlists`, `/v1/playlists/{id}/items`, `/v1/me/tracks`), `429` + `Retry-After`, `snapshot_id` cache invalidation, and track relinking (`linked_from`). |
| **Multi-Source Enrichment** | `src/core/enrichment/` | Extensible `EnrichmentProvider` pipeline (`ReccoBeats`, `Last.fm`, `MusicBrainz`, `Deezer ID`, `iTunes`, `Wikidata/Wikipedia REST`) + hierarchical `MacroGenre ↔ MicroGenre` taxonomy mapping. |
| **5-Signal Classifier** | `src/core/classifier/` | Adaptive scoring combining: (1) Script/Language/Country, (2) Macro/Micro Genre, (3) Playlist Name/Description Semantics, (4) Library Co-occurrence, (5) Variance-Weighted Acoustic Distance + Outlier Detector + Orphan Clusterer. |
| **Zero-Delay Audio Engine** | `src/core/audio/` | Singleton `AudioContext` (iOS PWA safe), `N+3` prefetching, fresh Deezer preview resolution from `deezer_track_id` with iTunes fallback. |
| **Exportify Bidirectional** | `src/core/exportify/` | Exact 25-column Exportify CSV/ZIP export and CSV import to hydrate `tracks_catalog` (`audio_features_json`, `isrc`, `record_label`). |
| **Multi-User Concurrency** | `src/core/concurrency/` | Supabase Realtime Presence active user counter + cooperative `sync_jobs` queuing + `api_rate_limits` provider permits. |

---

## 4. Client & State Architecture

- **Theme & Zero-FOUC:** Inline `<head>` script sets `data-theme` and `.dark` prior to hydration; `ThemeProvider` syncs `localStorage` + cookie.
- **Lightweight i18n:** Typed dictionary parity (`pt-BR` default, `en-US`) with instant toggle via `LocaleProvider` (zero heavy runtime i18n bundle).
- **UI & Staging:** Hi-Fi Industrial + Editorial components (`src/components/ui/`) backed by `framer-motion` dry mechanical presets (`src/lib/motion.ts`) and Zustand staging stores in Phase 1+.
