import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { getSession } from "@/lib/security/session";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dashboard",
};

async function AuthenticatedDashboard() {
  const session = await getSession();
  if (!session) redirect("/");

  const db = createSupabaseServiceRoleClient();
  const { data: profile } = await db
    .from("profiles")
    .select("id, spotify_user_id, display_name, avatar_url")
    .eq("id", session.uid)
    .maybeSingle();

  if (!profile) redirect("/");

  return (
    <DashboardClient
      profile={{
        id: profile.id,
        spotifyUserId: profile.spotify_user_id,
        displayName: profile.display_name,
        avatarUrl: profile.avatar_url,
      }}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg font-mono text-xs uppercase tracking-widest text-text-secondary">
          Sleeve · ...
        </div>
      }
    >
      <AuthenticatedDashboard />
    </Suspense>
  );
}
