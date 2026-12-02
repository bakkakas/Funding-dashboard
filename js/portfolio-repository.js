export const conflictMessage =
  "다른 창에서 변경됐거나 삭제된 항목입니다. 입력은 유지되며, 새로고침 후 다시 확인해 주세요.";
function requireResult(result) {
  if (result.error)
    throw Error(
      result.error.code === "PGRST116" ? conflictMessage : result.error.message,
    );
  return result.data;
}
export function createPortfolioRepository(db) {
  return {
    async load(user) {
      return requireResult(
        await db.rpc("get_portfolio_state", { p_user: user }),
      );
    },
    async history(user) {
      return requireResult(
        await db
          .from("portfolio_snapshots")
          .select("*")
          .eq("user_id", user)
          .order("snapshot_date"),
      );
    },
    async runs(user) {
      return requireResult(
        await db
          .from("portfolio_snapshot_runs")
          .select("snapshot_date,status,finished_at,error")
          .eq("user_id", user)
          .order("snapshot_date", { ascending: false })
          .limit(31),
      );
    },
    async saveSnapshot(user, revision, date, snapshot) {
      return requireResult(
        await db.rpc("save_browser_portfolio_snapshot", {
          p_user: user,
          p_revision: revision,
          p_date: date,
          p_value: snapshot.total_value_krw,
          p_classes: snapshot.class_values,
        }),
      );
    },
    async update(table, user, original, patch) {
      if (!original?.id || !original?.updated_at) throw Error(conflictMessage);
      return requireResult(
        await db
          .from(table)
          .update(patch)
          .eq("id", original.id)
          .eq("user_id", user)
          .eq("updated_at", original.updated_at)
          .select()
          .single(),
      );
    },
    async remove(table, user, original) {
      if (!original?.id || !original?.updated_at) throw Error(conflictMessage);
      return requireResult(
        await db.rpc("delete_portfolio_entry", {
          p_user: user,
          p_table: table,
          p_id: original.id,
          p_updated_at: original.updated_at,
        }),
      );
    },
    async deletions(user) {
      return requireResult(
        await db.rpc("list_portfolio_deletions", { p_user: user }),
      );
    },
    async restore(user, id, revision) {
      return requireResult(
        await db.rpc("restore_portfolio_deletion", {
          p_user: user,
          p_id: id,
          p_revision: revision,
        }),
      );
    },
    async insert(table, user, patch) {
      return requireResult(
        await db
          .from(table)
          .insert({ ...patch, user_id: user })
          .select()
          .single(),
      );
    },
    async settings(user, revision, patch) {
      return requireResult(
        await db.rpc("update_portfolio_settings", {
          p_user: user,
          p_revision: revision,
          p_patch: patch,
        }),
      );
    },
  };
}
