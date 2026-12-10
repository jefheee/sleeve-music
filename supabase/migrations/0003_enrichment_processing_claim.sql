-- ============================================================================
-- Sleeve — 0003 Atomic Multi-Worker Enrichment Claim (Phase 2.6)
-- Allows 3+ concurrent client enrichment workers to claim disjoint 40-track
-- batches safely using FOR UPDATE SKIP LOCKED and 45s stale worker recovery.
-- ============================================================================

ALTER TABLE public.tracks_catalog
  DROP CONSTRAINT IF EXISTS ck_tracks_catalog_status;

ALTER TABLE public.tracks_catalog
  ADD CONSTRAINT ck_tracks_catalog_status
  CHECK (enrichment_status IN ('pending', 'processing', 'partial', 'complete', 'failed'));

CREATE OR REPLACE FUNCTION public.sleeve_claim_enrich_batch(
  p_track_ids text[],
  p_limit integer DEFAULT 40
)
RETURNS TABLE (spotify_track_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Reclaim stale tracks stuck in 'processing' for > 45s
  UPDATE public.tracks_catalog tc
     SET enrichment_status = 'pending'
   WHERE tc.enrichment_status = 'processing'
     AND (tc.enriched_at IS NULL OR tc.enriched_at < now() - interval '45 seconds');

  RETURN QUERY
  WITH candidate AS (
    SELECT tc.spotify_track_id
    FROM public.tracks_catalog tc
    INNER JOIN unnest(p_track_ids) WITH ORDINALITY AS ord(id, pos)
      ON ord.id = tc.spotify_track_id
    WHERE tc.enrichment_status IN ('pending', 'failed')
    ORDER BY ord.pos ASC
    LIMIT GREATEST(1, LEAST(p_limit, 60))
    FOR UPDATE OF tc SKIP LOCKED
  )
  UPDATE public.tracks_catalog target
     SET enrichment_status = 'processing',
         enriched_at = now()
    FROM candidate
   WHERE target.spotify_track_id = candidate.spotify_track_id
  RETURNING target.spotify_track_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sleeve_claim_enrich_batch(text[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sleeve_claim_enrich_batch(text[], integer) TO service_role;
