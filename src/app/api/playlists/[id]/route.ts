import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

const BodySchema = z.object({ excludedFromAuto: z.boolean() }).strict();

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "invalid_id" }, { status: 400 });

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const db = createSupabaseServiceRoleClient();
  const { data, error } = await db
    .from("playlists")
    .update({ excluded_from_auto: parsed.data.excludedFromAuto })
    .eq("id", id)
    .eq("user_id", auth.session.uid)
    .select("id, excluded_from_auto")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "update_failed" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ id: data.id, excludedFromAuto: data.excluded_from_auto });
}
