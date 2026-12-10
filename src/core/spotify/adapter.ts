import { z } from "zod";
import { SpotifyApiError, SpotifyRateLimitedError } from "./errors";
import type {
  LibraryEntry,
  NormalizedTrack,
  SpotifyClientOptions,
  SpotifyMe,
  SpotifyPage,
  SpotifyPlaylistSummary,
} from "./types";

const API = "https://api.spotify.com/v1";

/** Spotify 2026 endpoints used by Sleeve. */
export const SPOTIFY_ENDPOINTS = {
  me: `${API}/me`,
  mePlaylists: `${API}/me/playlists`,
  meTracks: `${API}/me/tracks`,
  meTopArtists: `${API}/me/top/artists`,
  meFollowingArtists: `${API}/me/following?type=artist`,
  meRecentlyPlayed: `${API}/me/player/recently-played`,
  playlistItems: (id: string) => `${API}/playlists/${encodeURIComponent(id)}/items`,
} as const;

const ImageSchema = z.object({ url: z.string() }).passthrough();

const MeSchema = z
  .object({
    id: z.string(),
    display_name: z.string().nullable().optional(),
    country: z.string().nullable().optional(),
    images: z.array(ImageSchema).nullable().optional(),
  })
  .passthrough();

const TrackSchema = z
  .object({
    id: z.string().nullable().optional(),
    uri: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    type: z.string().nullable().optional(),
    is_local: z.boolean().nullable().optional(),
    duration_ms: z.number().nullable().optional(),
    explicit: z.boolean().nullable().optional(),
    popularity: z.number().nullable().optional(),
    external_ids: z.object({ isrc: z.string().nullable().optional() }).passthrough().nullable().optional(),
    album: z
      .object({
        name: z.string().nullable().optional(),
        release_date: z.string().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    artists: z
      .array(z.object({ id: z.string().nullable().optional(), name: z.string().nullable().optional() }).passthrough())
      .nullable()
      .optional(),
  })
  .passthrough();

const EntrySchema = z
  .object({
    added_at: z.string().nullable().optional(),
    added_by: z.object({ id: z.string().nullable().optional() }).passthrough().nullable().optional(),
    is_local: z.boolean().nullable().optional(),
    // 2026 shape uses `item`; legacy shape uses `track`.
    item: TrackSchema.nullable().optional(),
    track: TrackSchema.nullable().optional(),
  })
  .passthrough();

const PageShape = z.object({
  items: z.array(z.unknown()),
  total: z.number().optional(),
  offset: z.number().optional(),
  limit: z.number().optional(),
});

const PlaylistSchema = z
  .object({
    id: z.string(),
    name: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    snapshot_id: z.string().nullable().optional(),
    collaborative: z.boolean().nullable().optional(),
    images: z.array(ImageSchema).nullable().optional(),
    owner: z.object({ id: z.string().nullable().optional() }).passthrough().nullable().optional(),
    items: z.object({ total: z.number().optional() }).passthrough().nullable().optional(),
    tracks: z.object({ total: z.number().optional() }).passthrough().nullable().optional(),
  })
  .passthrough();

/** Returns a normalized track, or null when the item must be ignored. */
export function normalizeTrack(raw: z.infer<typeof TrackSchema> | null | undefined): NormalizedTrack | null {
  if (!raw) return null;
  if (raw.is_local === true) return null;
  if (raw.type && raw.type !== "track") return null; // episodes / audiobooks
  if (!raw.id || !raw.name?.trim()) return null;
  return {
    id: raw.id,
    uri: raw.uri ?? `spotify:track:${raw.id}`,
    title: raw.name,
    artists: (raw.artists ?? [])
      .filter((a) => a.name?.trim())
      .map((a) => ({ id: a.id ?? null, name: a.name as string })),
    albumName: raw.album?.name ?? null,
    releaseDate: raw.album?.release_date ?? null,
    durationMs: raw.duration_ms ?? null,
    popularity: raw.popularity ?? null,
    explicit: raw.explicit ?? false,
    isrc: raw.external_ids?.isrc?.toUpperCase() ?? null,
  };
}

/** Defensive parsing of a raw items array (tolerates `item`/`track` null, local, episodes). */
export function parseEntries(rawItems: unknown[], offset: number): { entries: LibraryEntry[]; skipped: number } {
  const entries: LibraryEntry[] = [];
  let skipped = 0;
  rawItems.forEach((raw, index) => {
    const parsed = EntrySchema.safeParse(raw);
    if (!parsed.success) {
      skipped += 1;
      return;
    }
    const entry = parsed.data;
    if (entry.is_local === true) {
      skipped += 1;
      return;
    }
    const track = normalizeTrack(entry.item ?? entry.track);
    if (!track) {
      skipped += 1;
      return;
    }
    entries.push({
      track,
      addedAt: entry.added_at ?? null,
      addedBy: entry.added_by?.id || null,
      position: offset + index,
    });
  });
  return { entries, skipped };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class SpotifyClient {
  private readonly fetchImpl: typeof fetch;
  private readonly maxInline: number;

  constructor(private readonly options: SpotifyClientOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxInline = options.maxInlineRetryAfterSeconds ?? 5;
  }

  private async request(url: string): Promise<unknown> {
    let token = await this.options.tokens.getAccessToken();
    let refreshed = false;
    let serverErrors = 0;
    let rateLimitRetries = 0;

    for (;;) {
      const res = await this.fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });

      if (res.ok) return res.json();

      if (res.status === 401 && !refreshed) {
        refreshed = true;
        token = await this.options.tokens.refreshAccessToken(token);
        continue;
      }

      if (res.status === 429) {
        const retryAfter = Math.max(1, Number(res.headers.get("retry-after") ?? "1") || 1);
        await this.options.onRateLimited?.(retryAfter);
        if (retryAfter <= this.maxInline && rateLimitRetries < 2) {
          rateLimitRetries += 1;
          await sleep(retryAfter * 1000 + 250);
          continue;
        }
        throw new SpotifyRateLimitedError(retryAfter);
      }

      if ((res.status === 502 || res.status === 503 || res.status === 504) && serverErrors < 3) {
        serverErrors += 1;
        await sleep(500 * 2 ** (serverErrors - 1));
        continue;
      }

      let message = `Spotify request failed (${res.status})`;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body?.error?.message) message = body.error.message;
      } catch {
        // ignore body parse failures
      }
      throw new SpotifyApiError(res.status, message);
    }
  }

  async getMe(): Promise<SpotifyMe> {
    const me = MeSchema.parse(await this.request(SPOTIFY_ENDPOINTS.me));
    return {
      id: me.id,
      displayName: me.display_name ?? null,
      avatarUrl: me.images?.[0]?.url ?? null,
      country: me.country ?? null,
    };
  }

  async listPlaylists(offset = 0, limit = 50): Promise<{ items: SpotifyPlaylistSummary[]; total: number }> {
    const page = PageShape.parse(await this.request(`${SPOTIFY_ENDPOINTS.mePlaylists}?offset=${offset}&limit=${limit}`));
    const items: SpotifyPlaylistSummary[] = [];
    for (const raw of page.items) {
      const parsed = PlaylistSchema.safeParse(raw); // null playlists are possible
      if (!parsed.success) continue;
      const p = parsed.data;
      items.push({
        id: p.id,
        name: p.name?.trim() || "—",
        description: p.description ?? null,
        imageUrl: p.images?.[0]?.url ?? null,
        snapshotId: p.snapshot_id ?? null,
        trackCount: p.items?.total ?? p.tracks?.total ?? 0,
        ownerId: p.owner?.id ?? null,
        isCollaborative: p.collaborative ?? false,
      });
    }
    return { items, total: page.total ?? items.length };
  }

  async listAllPlaylists(): Promise<SpotifyPlaylistSummary[]> {
    const all: SpotifyPlaylistSummary[] = [];
    let offset = 0;
    for (;;) {
      const { items, total } = await this.listPlaylists(offset, 50);
      all.push(...items);
      offset += 50;
      if (offset >= total) break;
    }
    return all;
  }

  async getLikedTotal(): Promise<number> {
    const page = PageShape.parse(await this.request(`${SPOTIFY_ENDPOINTS.meTracks}?limit=1`));
    return page.total ?? 0;
  }

  async getLikedPage(offset: number, limit = 50): Promise<SpotifyPage<LibraryEntry>> {
    return this.page(`${SPOTIFY_ENDPOINTS.meTracks}?offset=${offset}&limit=${limit}`, offset, limit);
  }

  async getPlaylistItemsPage(playlistId: string, offset: number, limit = 100): Promise<SpotifyPage<LibraryEntry>> {
    return this.page(`${SPOTIFY_ENDPOINTS.playlistItems(playlistId)}?offset=${offset}&limit=${limit}`, offset, limit);
  }

  /** Resilient fetch for Top Artists (medium_term); silently returns [] on 403. */
  async getTopArtists(limit = 50): Promise<{ id: string; name: string; genres: string[] }[]> {
    try {
      const data = (await this.request(
        `${SPOTIFY_ENDPOINTS.meTopArtists}?limit=${limit}&time_range=medium_term`,
      )) as { items?: { id?: string; name?: string; genres?: string[] }[] };
      return (data.items ?? [])
        .filter((a): a is { id: string; name: string; genres?: string[] } => Boolean(a.id && a.name))
        .map((a) => ({ id: a.id, name: a.name, genres: a.genres ?? [] }));
    } catch {
      return [];
    }
  }

  /** Resilient fetch for Followed Artists; silently returns [] on 403. */
  async getFollowedArtists(limit = 50): Promise<{ id: string; name: string; genres: string[] }[]> {
    try {
      const data = (await this.request(
        `${SPOTIFY_ENDPOINTS.meFollowingArtists}&limit=${limit}`,
      )) as { artists?: { items?: { id?: string; name?: string; genres?: string[] }[] } };
      return (data.artists?.items ?? [])
        .filter((a): a is { id: string; name: string; genres?: string[] } => Boolean(a.id && a.name))
        .map((a) => ({ id: a.id, name: a.name, genres: a.genres ?? [] }));
    } catch {
      return [];
    }
  }

  /** Resilient fetch for Recently Played tracks; silently returns [] on 403. */
  async getRecentlyPlayed(limit = 50): Promise<NormalizedTrack[]> {
    try {
      const data = (await this.request(
        `${SPOTIFY_ENDPOINTS.meRecentlyPlayed}?limit=${limit}`,
      )) as { items?: { track?: z.infer<typeof TrackSchema> }[] };
      return (data.items ?? [])
        .map((i) => normalizeTrack(i.track))
        .filter((t): t is NormalizedTrack => t !== null);
    } catch {
      return [];
    }
  }

  private async page(url: string, offset: number, limit: number): Promise<SpotifyPage<LibraryEntry>> {
    const page = PageShape.parse(await this.request(url));
    const { entries, skipped } = parseEntries(page.items, offset);
    return {
      items: entries,
      total: page.total ?? offset + page.items.length,
      offset,
      limit,
      rawCount: page.items.length,
      skippedCount: skipped,
    };
  }
}
