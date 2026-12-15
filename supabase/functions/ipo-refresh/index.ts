import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { collectIpos } from "../_shared/ipo-collector.js";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
async function rpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await db.rpc(name, args);
  if (error) {
    console.error("IPO database operation", name, error.code);
    throw Error("Database operation failed");
  }
  return data;
}
Deno.serve(async (req) => {
  if (req.method === "GET") return reply({ version: "ipo-private-v3" });
  if (req.method !== "POST") return reply({ error: "method not allowed" }, 405);
  let claim: string | null = null;
  try {
    const token =
      req.headers.get("authorization")?.replace(/^Bearer /, "") || "";
    if (!token || !(await rpc("authorize_ipo_scheduler", { token })))
      return reply({ error: "unauthorized" }, 401);
    claim = await rpc("claim_ipo_refresh");
    if (!claim) return reply({ status: "already running" }, 202);
    const { data, error } = await db
      .from("ipo_snapshots")
      .select("payload")
      .limit(1)
      .maybeSingle();
    if (error || !data) throw Error("No configured private account");
    const payload = await collectIpos({ previous: data.payload });
    const message =
      payload.errors.length || payload.detailErrors.length
        ? `${payload.errors.length} price histories and ${payload.detailErrors.length} offering details need attention`
        : null;
    const saved = await rpc("finish_ipo_refresh", {
      p_claim: claim,
      p_payload: payload,
      p_error: message,
    });
    if (!saved) throw Error("Superseded refresh");
    return reply(
      {
        status: message ? "partial" : "ok",
        stocks: payload.stocks.length,
        failed: payload.errors.length,
        detailFailed: payload.detailErrors.length,
      },
      message ? 207 : 200,
    );
  } catch {
    if (claim)
      await rpc("finish_ipo_refresh", {
        p_claim: claim,
        p_payload: null,
        p_error: "Data refresh failed; last successful snapshot retained",
      }).catch(() => {});
    return reply({ error: "Private IPO refresh failed" }, 500);
  }
});
