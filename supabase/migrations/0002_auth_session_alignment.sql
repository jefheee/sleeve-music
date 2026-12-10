-- ============================================================================
-- Sleeve — 0002 Auth/Session alignment + cooperative sync semaphore (Phase 1)
-- ============================================================================
-- Auth model: Sleeve mirrors every Spotify identity into auth.users (created
-- server-side with the admin API, metadata.spotify_user_id). profiles.id is the
-- auth.users id, so RLS (auth.uid()) and Realtime stay consistent.
-- Tokens live only in public.spotify_tokens (service_role only).

-- One active sync job per user and type (queued/running/paused).
CREATE UNIQUE INDEX uq_sync_jobs_user_active
  ON public.sync_jobs (user_id, job_type)
  WHERE status IN ('queued', 'running', 'paused');

-- Hard-block any client role from the token vault (defense in depth on top of RLS).
REVOKE ALL ON public.spotify_tokens FROM anon, authenticated;

-- Clients may read but never mutate job/semaphore/catalog state directly.
REVOKE INSERT, UPDATE, DELETE ON public.sync_jobs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.api_rate_limits FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tracks_catalog FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- Cooperative semaphore: atomically claims/queues a sync slot for a job.
-- Reaps dead workers (running with heartbeat older than 60s -> paused).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sleeve_claim_sync_slot(p_job_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_job public.sync_jobs%ROWTYPE;
  v_max integer;
  v_running integer;
  v_ahead integer;
BEGIN
  SELECT max_concurrent INTO v_max
  FROM public.api_rate_limits
  WHERE provider = 'spotify'
  FOR UPDATE;

  IF v_max IS NULL THEN
    RETURN jsonb_build_object('status', 'failed', 'queue_position', 0);
  END IF;

  UPDATE public.sync_jobs
     SET status = 'paused', queue_position = 0
   WHERE status = 'running'
     AND (heartbeat_at IS NULL OR heartbeat_at < now() - interval '60 seconds')
     AND id <> p_job_id;

  SELECT * INTO v_job FROM public.sync_jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'failed', 'queue_position', 0);
  END IF;

  IF v_job.status IN ('completed', 'failed') THEN
    RETURN jsonb_build_object('status', v_job.status, 'queue_position', 0);
  END IF;

  IF v_job.status = 'running' THEN
    UPDATE public.sync_jobs SET heartbeat_at = now() WHERE id = p_job_id;
    RETURN jsonb_build_object('status', 'running', 'queue_position', 0);
  END IF;

  SELECT count(*) INTO v_running
  FROM public.sync_jobs
  WHERE status = 'running' AND job_type = 'library_sync';

  SELECT count(*) INTO v_ahead
  FROM public.sync_jobs
  WHERE status = 'queued' AND job_type = 'library_sync'
    AND (created_at, id) < (v_job.created_at, v_job.id);

  IF v_running < v_max AND v_ahead = 0 THEN
    UPDATE public.sync_jobs
       SET status = 'running', queue_position = 0, heartbeat_at = now(), error_message = NULL
     WHERE id = p_job_id;
    UPDATE public.api_rate_limits SET active_workers = v_running + 1 WHERE provider = 'spotify';
    RETURN jsonb_build_object('status', 'running', 'queue_position', 0);
  END IF;

  UPDATE public.sync_jobs
     SET status = 'queued', queue_position = v_ahead + 1, heartbeat_at = now()
   WHERE id = p_job_id;
  RETURN jsonb_build_object('status', 'queued', 'queue_position', v_ahead + 1);
END;
$$;

-- Releases a job's slot (completed/paused/failed) and resyncs active_workers.
CREATE OR REPLACE FUNCTION public.sleeve_release_sync_slot(p_job_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_status NOT IN ('completed', 'paused', 'failed') THEN
    RAISE EXCEPTION 'invalid release status %', p_status;
  END IF;

  UPDATE public.sync_jobs
     SET status = p_status, queue_position = 0, heartbeat_at = now()
   WHERE id = p_job_id;

  UPDATE public.api_rate_limits
     SET active_workers = (
       SELECT count(*) FROM public.sync_jobs
       WHERE status = 'running' AND job_type = 'library_sync'
     )
   WHERE provider = 'spotify';
END;
$$;

REVOKE ALL ON FUNCTION public.sleeve_claim_sync_slot(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sleeve_release_sync_slot(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sleeve_claim_sync_slot(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.sleeve_release_sync_slot(uuid, text) TO service_role;

-- Spotify free-tier cooperative limit (see api_rate_limits): 3 concurrent heavy syncs.
UPDATE public.api_rate_limits SET max_concurrent = 3 WHERE provider = 'spotify';
