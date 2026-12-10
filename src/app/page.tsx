import { Suspense } from "react";
import { HomeShell, type HomeInitialUser } from "@/components/home/HomeShell";
import { getSession } from "@/lib/security/session";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

async function HomeWithSession() {
  let initialUser: HomeInitialUser | null = null;
  try {
    const session = await getSession();
    if (session) {
      const db = createSupabaseServiceRoleClient();
      const { data } = await db
        .from("profiles")
        .select("id, spotify_user_id, display_name, avatar_url")
        .eq("id", session.uid)
        .maybeSingle();

      if (data) {
        initialUser = {
          id: data.id,
          spotifyUserId: data.spotify_user_id,
          displayName: data.display_name,
          avatarUrl: data.avatar_url,
        };
      }
    }
  } catch {
    initialUser = null;
  }

  return <HomeShell initialUser={initialUser} />;
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeShell initialUser={null} />}>
      <HomeWithSession />
    </Suspense>
  );
}
