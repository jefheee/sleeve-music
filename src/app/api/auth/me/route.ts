import { NextResponse } from "next/server";
import { getSession } from "@/lib/security/session";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401 });

  const db = createSupabaseServiceRoleClient();
  const { data } = await db
    .from("profiles")
    .select("id, spotify_user_id, display_name, avatar_url, locale, theme")
    .eq("id", session.uid)
    .maybeSingle();
  if (!data) return NextResponse.json({ authenticated: false }, { status: 401 });

  return NextResponse.json({
    authenticated: true,
    profile: {
      id: data.id,
      spotifyUserId: data.spotify_user_id,
      displayName: data.display_name,
      avatarUrl: data.avatar_url,
      locale: data.locale,
      theme: data.theme,
    },
  });
}
