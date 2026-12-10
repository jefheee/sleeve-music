-- ============================================================================
-- Sleeve — Initial PostgreSQL / Supabase Schema (Phase 0)
-- Target: Zero-cost MVP today, Multi-user SaaS-ready tomorrow (2,000-20,000+ tracks)
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- Shared Trigger Function: updated_at auto-maintenance
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (1:1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  spotify_user_id text NULL,
  display_name text NULL,
  avatar_url text NULL,
  locale text NOT NULL DEFAULT 'pt-BR',
  theme text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_profiles PRIMARY KEY (id),
  CONSTRAINT fk_profiles_auth_user FOREIGN KEY (id) REFERENCES auth.users (id) ON DELETE CASCADE,
  CONSTRAINT uq_profiles_spotify_user_id UNIQUE (spotify_user_id),
  CONSTRAINT ck_profiles_spotify_user_id_nonempty CHECK (spotify_user_id IS NULL OR length(btrim(spotify_user_id)) > 0),
  CONSTRAINT ck_profiles_locale CHECK (locale IN ('pt-BR', 'en-US')),
  CONSTRAINT ck_profiles_theme CHECK (theme IN ('light', 'dark', 'system'))
);

COMMENT ON TABLE public.profiles IS 'User profile preferences and linked Spotify identity.';
COMMENT ON COLUMN public.profiles.spotify_user_id IS 'Canonical Spotify user ID; null until OAuth PKCE onboarding completes.';

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY profiles_insert_own
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 2. spotify_tokens (Strict Server-Side / Service Role Only Vault)
-- ----------------------------------------------------------------------------
CREATE TABLE public.spotify_tokens (
  user_id uuid NOT NULL,
  access_token_enc text NOT NULL,
  refresh_token_enc text NOT NULL,
  expires_at timestamptz NOT NULL,
  scope text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_spotify_tokens PRIMARY KEY (user_id),
  CONSTRAINT fk_spotify_tokens_profile FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT ck_spotify_tokens_access_nonempty CHECK (length(btrim(access_token_enc)) > 0),
  CONSTRAINT ck_spotify_tokens_refresh_nonempty CHECK (length(btrim(refresh_token_enc)) > 0)
);

COMMENT ON TABLE public.spotify_tokens IS 'AES-256-GCM encrypted OAuth tokens. Zero RLS client policies; accessible exclusively via server-side service_role.';

CREATE TRIGGER trg_spotify_tokens_updated_at
  BEFORE UPDATE ON public.spotify_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.spotify_tokens ENABLE ROW LEVEL SECURITY;
-- Intentionally NO SELECT/INSERT/UPDATE/DELETE policies for anon or authenticated.

-- ----------------------------------------------------------------------------
-- 3. playlists (Per-user synced Spotify playlists + classification profiles)
-- ----------------------------------------------------------------------------
CREATE TABLE public.playlists (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  spotify_playlist_id text NOT NULL,
  name text NOT NULL,
  description text NULL,
  image_url text NULL,
  snapshot_id text NULL,
  track_count integer NOT NULL DEFAULT 0,
  is_owned boolean NOT NULL DEFAULT false,
  is_collaborative boolean NOT NULL DEFAULT false,
  excluded_from_auto boolean NOT NULL DEFAULT false,
  centroid_json jsonb NULL,
  variance_json jsonb NULL,
  semantic_priors_json jsonb NULL,
  dominant_scripts_json jsonb NULL,
  dominant_countries_json jsonb NULL,
  last_synced_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_playlists PRIMARY KEY (id),
  CONSTRAINT fk_playlists_profile FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT uq_playlists_user_spotify_id UNIQUE (user_id, spotify_playlist_id),
  CONSTRAINT ck_playlists_spotify_id_nonempty CHECK (length(btrim(spotify_playlist_id)) > 0),
  CONSTRAINT ck_playlists_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT ck_playlists_track_count_nonneg CHECK (track_count >= 0),
  CONSTRAINT ck_playlists_centroid_obj CHECK (centroid_json IS NULL OR jsonb_typeof(centroid_json) = 'object'),
  CONSTRAINT ck_playlists_variance_obj CHECK (variance_json IS NULL OR jsonb_typeof(variance_json) = 'object'),
  CONSTRAINT ck_playlists_semantic_obj CHECK (semantic_priors_json IS NULL OR jsonb_typeof(semantic_priors_json) = 'object'),
  CONSTRAINT ck_playlists_scripts_obj CHECK (dominant_scripts_json IS NULL OR jsonb_typeof(dominant_scripts_json) = 'object'),
  CONSTRAINT ck_playlists_countries_obj CHECK (dominant_countries_json IS NULL OR jsonb_typeof(dominant_countries_json) = 'object')
);

COMMENT ON TABLE public.playlists IS 'User Spotify playlists with snapshot_id cache key, acoustic centroids/variances, and semantic/cultural priors.';
COMMENT ON COLUMN public.playlists.centroid_json IS 'Median acoustic feature vector computed across non-outlier tracks in this playlist.';
COMMENT ON COLUMN public.playlists.variance_json IS 'Per-dimension standard deviation used by the adaptive classifier to weight rigid vs eclectic dimensions.';

CREATE INDEX ix_playlists_user_id ON public.playlists (user_id);
CREATE INDEX ix_playlists_user_auto ON public.playlists (user_id, excluded_from_auto) WHERE excluded_from_auto = false;

CREATE TRIGGER trg_playlists_updated_at
  BEFORE UPDATE ON public.playlists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;

CREATE POLICY playlists_select_own
  ON public.playlists
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY playlists_insert_own
  ON public.playlists
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY playlists_update_own
  ON public.playlists
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY playlists_delete_own
  ON public.playlists
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. tracks_catalog (Global Shared Catalog Across All Users)
-- ----------------------------------------------------------------------------
CREATE TABLE public.tracks_catalog (
  spotify_track_id text NOT NULL,
  isrc text NULL,
  title text NOT NULL,
  title_norm text NOT NULL,
  artists_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  artist_norm text NOT NULL,
  album_name text NULL,
  release_date text NULL,
  duration_ms integer NULL,
  popularity integer NULL,
  explicit boolean NOT NULL DEFAULT false,
  record_label text NULL,
  script_detected text NOT NULL DEFAULT 'latin',
  origin_country text NULL,
  primary_language text NULL,
  macro_genres_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  micro_genres_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  community_tags_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  audio_features_json jsonb NULL,
  deezer_track_id bigint NULL,
  itunes_preview_url text NULL,
  enrichment_sources_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  enrichment_status text NOT NULL DEFAULT 'pending',
  enriched_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_tracks_catalog PRIMARY KEY (spotify_track_id),
  CONSTRAINT ck_tracks_catalog_id_nonempty CHECK (length(btrim(spotify_track_id)) > 0),
  CONSTRAINT ck_tracks_catalog_title_nonempty CHECK (length(btrim(title)) > 0),
  CONSTRAINT ck_tracks_catalog_duration_nonneg CHECK (duration_ms IS NULL OR duration_ms >= 0),
  CONSTRAINT ck_tracks_catalog_popularity_range CHECK (popularity IS NULL OR (popularity >= 0 AND popularity <= 100)),
  CONSTRAINT ck_tracks_catalog_script CHECK (script_detected IN ('latin', 'cyrillic', 'cjk', 'arabic', 'mixed')),
  CONSTRAINT ck_tracks_catalog_status CHECK (enrichment_status IN ('pending', 'partial', 'complete', 'failed')),
  CONSTRAINT ck_tracks_catalog_artists_arr CHECK (jsonb_typeof(artists_json) = 'array'),
  CONSTRAINT ck_tracks_catalog_macro_arr CHECK (jsonb_typeof(macro_genres_json) = 'array'),
  CONSTRAINT ck_tracks_catalog_micro_arr CHECK (jsonb_typeof(micro_genres_json) = 'array'),
  CONSTRAINT ck_tracks_catalog_tags_arr CHECK (jsonb_typeof(community_tags_json) = 'array'),
  CONSTRAINT ck_tracks_catalog_audio_obj CHECK (audio_features_json IS NULL OR jsonb_typeof(audio_features_json) = 'object'),
  CONSTRAINT ck_tracks_catalog_sources_arr CHECK (jsonb_typeof(enrichment_sources_json) = 'array')
);

COMMENT ON TABLE public.tracks_catalog IS 'Global shared track metadata and multi-source enrichment cache shared across all users to minimize external API calls.';
COMMENT ON COLUMN public.tracks_catalog.deezer_track_id IS 'Permanent Deezer numeric track ID ONLY. NEVER store temporary signed Deezer MP3 preview URLs here; resolve fresh preview URLs on demand at playback time.';
COMMENT ON COLUMN public.tracks_catalog.origin_country IS 'ISO 3166-1 alpha-2 country code derived from MusicBrainz artist area and ISRC country prefix.';

CREATE INDEX ix_tracks_catalog_isrc ON public.tracks_catalog (isrc) WHERE isrc IS NOT NULL;
CREATE INDEX ix_tracks_catalog_enrichment_status ON public.tracks_catalog (enrichment_status, enriched_at);
CREATE INDEX ix_tracks_catalog_norm_lookup ON public.tracks_catalog (artist_norm, title_norm);

CREATE TRIGGER trg_tracks_catalog_updated_at
  BEFORE UPDATE ON public.tracks_catalog
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tracks_catalog ENABLE ROW LEVEL SECURITY;

CREATE POLICY tracks_catalog_select_authenticated
  ON public.tracks_catalog
  FOR SELECT
  TO authenticated
  USING (true);
-- Writes to tracks_catalog are performed strictly by server-side workers using service_role.

-- ----------------------------------------------------------------------------
-- 5. user_library_items (2,000 - 20,000+ track scale per user)
-- ----------------------------------------------------------------------------
CREATE TABLE public.user_library_items (
  id bigint GENERATED ALWAYS AS IDENTITY,
  user_id uuid NOT NULL,
  source_type text NOT NULL,
  playlist_id uuid NULL,
  spotify_track_id text NOT NULL,
  added_by text NULL,
  added_at timestamptz NULL,
  position integer NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_user_library_items PRIMARY KEY (id),
  CONSTRAINT fk_user_library_items_profile FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_library_items_playlist FOREIGN KEY (playlist_id) REFERENCES public.playlists (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_library_items_track FOREIGN KEY (spotify_track_id) REFERENCES public.tracks_catalog (spotify_track_id) ON DELETE RESTRICT,
  CONSTRAINT ck_user_library_items_source_type CHECK (source_type IN ('liked', 'playlist')),
  CONSTRAINT ck_user_library_items_source_playlist_consistency CHECK (
    (source_type = 'liked' AND playlist_id IS NULL) OR
    (source_type = 'playlist' AND playlist_id IS NOT NULL)
  ),
  CONSTRAINT ck_user_library_items_position_nonneg CHECK (position IS NULL OR position >= 0)
);

COMMENT ON TABLE public.user_library_items IS 'Normalized per-user library membership linking Liked Songs and Playlist tracks to the shared tracks_catalog.';

CREATE UNIQUE INDEX uq_user_library_items_liked
  ON public.user_library_items (user_id, spotify_track_id)
  WHERE source_type = 'liked';

CREATE UNIQUE INDEX uq_user_library_items_playlist_pos
  ON public.user_library_items (user_id, playlist_id, spotify_track_id, position)
  WHERE source_type = 'playlist';

CREATE INDEX ix_user_library_items_user_source_added
  ON public.user_library_items (user_id, source_type, added_at DESC);

CREATE INDEX ix_user_library_items_playlist_pos
  ON public.user_library_items (playlist_id, position)
  WHERE playlist_id IS NOT NULL;

CREATE INDEX ix_user_library_items_track_user
  ON public.user_library_items (spotify_track_id, user_id);

CREATE TRIGGER trg_user_library_items_updated_at
  BEFORE UPDATE ON public.user_library_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_library_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_library_items_select_own
  ON public.user_library_items
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY user_library_items_insert_own
  ON public.user_library_items
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY user_library_items_update_own
  ON public.user_library_items
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY user_library_items_delete_own
  ON public.user_library_items
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 6. mutation_batches (Staged changes, before-snapshots, and Undo history)
-- ----------------------------------------------------------------------------
CREATE TABLE public.mutation_batches (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'staged',
  operations_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  snapshots_before_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  applied_at timestamptz NULL,
  reverted_at timestamptz NULL,

  CONSTRAINT pk_mutation_batches PRIMARY KEY (id),
  CONSTRAINT fk_mutation_batches_profile FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT ck_mutation_batches_status CHECK (status IN ('staged', 'applying', 'applied', 'reverted', 'failed')),
  CONSTRAINT ck_mutation_batches_ops_arr CHECK (jsonb_typeof(operations_json) = 'array'),
  CONSTRAINT ck_mutation_batches_snapshots_obj CHECK (jsonb_typeof(snapshots_before_json) = 'object'),
  CONSTRAINT ck_mutation_batches_summary_obj CHECK (jsonb_typeof(summary_json) = 'object')
);

COMMENT ON TABLE public.mutation_batches IS 'Staged playlist mutation batches with pre-commit Spotify snapshot_ids enabling safe rollback/undo.';

CREATE INDEX ix_mutation_batches_user_status
  ON public.mutation_batches (user_id, status, created_at DESC);

ALTER TABLE public.mutation_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY mutation_batches_select_own
  ON public.mutation_batches
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY mutation_batches_insert_own
  ON public.mutation_batches
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY mutation_batches_update_own
  ON public.mutation_batches
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY mutation_batches_delete_own
  ON public.mutation_batches
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- ----------------------------------------------------------------------------
-- 7. sync_jobs (Resumable sync & multi-user queue tracking for 2,000+ tracks)
-- ----------------------------------------------------------------------------
CREATE TABLE public.sync_jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  job_type text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  total_items integer NOT NULL DEFAULT 0,
  processed_items integer NOT NULL DEFAULT 0,
  cursor_offset integer NOT NULL DEFAULT 0,
  queue_position integer NOT NULL DEFAULT 0,
  heartbeat_at timestamptz NULL,
  error_message text NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_sync_jobs PRIMARY KEY (id),
  CONSTRAINT fk_sync_jobs_profile FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE,
  CONSTRAINT ck_sync_jobs_type CHECK (job_type IN ('library_sync', 'enrichment', 'export', 'batch_commit')),
  CONSTRAINT ck_sync_jobs_status CHECK (status IN ('queued', 'running', 'paused', 'completed', 'failed')),
  CONSTRAINT ck_sync_jobs_total_nonneg CHECK (total_items >= 0),
  CONSTRAINT ck_sync_jobs_processed_range CHECK (processed_items >= 0 AND processed_items <= total_items),
  CONSTRAINT ck_sync_jobs_cursor_nonneg CHECK (cursor_offset >= 0),
  CONSTRAINT ck_sync_jobs_queue_pos_nonneg CHECK (queue_position >= 0)
);

COMMENT ON TABLE public.sync_jobs IS 'Resumable checkpointed background jobs for large library syncs, enrichment pipelines, batch commits, and ZIP exports.';

CREATE INDEX ix_sync_jobs_user_status
  ON public.sync_jobs (user_id, status, created_at DESC);

CREATE INDEX ix_sync_jobs_queue_order
  ON public.sync_jobs (status, queue_position, created_at)
  WHERE status IN ('queued', 'running');

CREATE TRIGGER trg_sync_jobs_updated_at
  BEFORE UPDATE ON public.sync_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY sync_jobs_select_own
  ON public.sync_jobs
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY sync_jobs_insert_own
  ON public.sync_jobs
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Job state progression and heartbeats are mutated server-side via service_role.

-- ----------------------------------------------------------------------------
-- 8. api_rate_limits (Global Multi-User Provider Semaphore)
-- ----------------------------------------------------------------------------
CREATE TABLE public.api_rate_limits (
  provider text NOT NULL,
  max_concurrent integer NOT NULL,
  active_workers integer NOT NULL DEFAULT 0,
  tokens_remaining integer NULL,
  retry_after_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),

  CONSTRAINT pk_api_rate_limits PRIMARY KEY (provider),
  CONSTRAINT ck_api_rate_limits_provider CHECK (
    provider IN ('spotify', 'deezer', 'musicbrainz', 'lastfm', 'reccobeats', 'wikidata')
  ),
  CONSTRAINT ck_api_rate_limits_max_concurrent CHECK (max_concurrent > 0),
  CONSTRAINT ck_api_rate_limits_active_nonneg CHECK (active_workers >= 0)
);

COMMENT ON TABLE public.api_rate_limits IS 'Global cooperative rate-limit semaphore shared across concurrent users to prevent upstream 429 storms.';

CREATE TRIGGER trg_api_rate_limits_updated_at
  BEFORE UPDATE ON public.api_rate_limits
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY api_rate_limits_select_authenticated
  ON public.api_rate_limits
  FOR SELECT
  TO authenticated
  USING (true);
-- Worker slot acquisition & release are executed server-side via service_role.

INSERT INTO public.api_rate_limits (provider, max_concurrent, active_workers, tokens_remaining)
VALUES
  ('spotify', 2, 0, 100),
  ('deezer', 4, 0, 50),
  ('musicbrainz', 1, 0, 1),
  ('lastfm', 3, 0, 60),
  ('reccobeats', 2, 0, 30),
  ('wikidata', 2, 0, 30)
ON CONFLICT (provider) DO NOTHING;

COMMIT;
