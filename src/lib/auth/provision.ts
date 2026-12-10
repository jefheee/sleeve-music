import "server-only";
import { createHash } from "node:crypto";
import type { SpotifyMe } from "@/core/spotify";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

/**
 * Mirrors a Spotify identity into auth.users (admin API) + public.profiles so that
 * profiles.id === auth.users.id and RLS / Realtime stay consistent.
 */
export async function upsertSpotifyUser(me: SpotifyMe): Promise<string> {
  const db = createSupabaseServiceRoleClient();

  const { data: existing } = await db
    .from("profiles")
    .select("id")
    .eq("spotify_user_id", me.id)
    .maybeSingle();

  if (existing) {
    await db
      .from("profiles")
      .update({ display_name: me.displayName, avatar_url: me.avatarUrl })
      .eq("id", existing.id);
    return existing.id;
  }

  const emailHash = createHash("sha256").update(me.id).digest("hex").slice(0, 24);
  const { data: created, error } = await db.auth.admin.createUser({
    email: `sp-${emailHash}@spotify.sleeve.local`,
    email_confirm: true,
    user_metadata: { spotify_user_id: me.id, provider: "spotify" },
  });
  if (error || !created.user) throw new Error("Failed to provision mirror auth user.");

  const { error: profileError } = await db.from("profiles").insert({
    id: created.user.id,
    spotify_user_id: me.id,
    display_name: me.displayName,
    avatar_url: me.avatarUrl,
  });
  if (profileError) {
    await db.auth.admin.deleteUser(created.user.id);
    throw new Error("Failed to create profile.");
  }
  return created.user.id;
}
