// Deletion history lives on the server: survives reloads, remains account-scoped.
export function createPortfolioUndo({
  root,
  repository,
  scope,
  getRevision,
  onRestore,
  getLang = () => "ko",
}) {
  let generation = 0,
    rows = [],
    busy = false,
    message = "",
    failed = false;
  const text = (ko, en) => (getLang() === "en" ? en : ko);
  function render() {
    root.replaceChildren();
    const details = document.createElement("details");
    details.open = rows.length > 0 || !!message;
    const summary = document.createElement("summary");
    summary.textContent =
      text(
        "최근 삭제 · 30일 이내 복구",
        "Recently deleted · restore within 30 days",
      ) + ` (${rows.length})`;
    details.append(summary);
    const note = document.createElement("p");
    note.className = "mini";
    note.textContent = text(
      "삭제한 플랫폼·자산·코인 항목을 되돌릴 수 있어요. 새로고침 후에도 유지됩니다.",
      "Restore deleted platforms, assets and coin entries, even after a reload.",
    );
    details.append(note);
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "chip";
    refresh.textContent = text("삭제 목록 새로고침", "Refresh deleted items");
    refresh.disabled = busy;
    refresh.onclick = () => load();
    details.append(refresh);
    const status = document.createElement("p");
    status.role = "status";
    status.setAttribute("aria-live", "polite");
    status.className = "mini";
    status.textContent =
      message ||
      (rows.length
        ? ""
        : text(
            "복구 가능한 삭제 내역이 없습니다.",
            "No recoverable deletions.",
          ));
    if (failed) status.style.color = "var(--bad)";
    details.append(status);
    const list = document.createElement("ul");
    list.className = "portfolio-undo-list";
    for (const row of rows) {
      const item = document.createElement("li"),
        label = document.createElement("span"),
        button = document.createElement("button");
      const name = row.platform_name || text("미지정", "Unassigned");
      label.textContent =
        (row.kind === "platform"
          ? `${name} · ${row.item_count}${text("개 자산", " assets")}`
          : `${name} · ${row.item_name}`) +
        " · " +
        new Date(row.deleted_at).toLocaleString(
          getLang() === "en" ? "en-US" : "ko-KR",
        );
      button.type = "button";
      button.className = "chip";
      button.textContent = text("삭제 취소", "Undo delete");
      button.dataset.undoId = row.id;
      button.disabled = busy;
      button.onclick = () => restore(row.id);
      item.append(label, button);
      list.append(item);
    }
    details.append(list);
    root.append(details);
  }
  async function load() {
    const owner = scope.capture(),
      ticket = ++generation;
    if (!owner.current()) return;
    try {
      const next = await repository.deletions(owner.user);
      if (!owner.current() || ticket !== generation) return;
      rows = next;
      failed = false;
      message = "";
      render();
    } catch (e) {
      if (owner.current() && ticket === generation) {
        message =
          text("삭제 목록 조회 실패: ", "Could not load deletions: ") +
          e.message;
        failed = true;
        render();
      }
    }
  }
  async function restore(id) {
    if (busy) return;
    const owner = scope.capture(),
      revision = getRevision();
    if (!owner.current()) return;
    if (!revision) {
      message = text(
        "자산을 불러온 뒤 다시 시도해 주세요.",
        "Wait for your portfolio to load, then retry.",
      );
      failed = true;
      render();
      return;
    }
    busy = true;
    failed = false;
    message = text("복구 중…", "Restoring…");
    render();
    scope.invalidate();
    try {
      await repository.restore(owner.user, id, revision);
      if (!owner.current()) return;
      generation++;
      rows = rows.filter((row) => row.id !== id);
      message = text("삭제를 취소했어요.", "Deletion undone.");
      render();
      await onRestore();
    } catch (e) {
      if (owner.current()) {
        message = e.message;
        failed = true;
      }
    } finally {
      if (owner.current()) {
        busy = false;
        render();
      }
    }
  }
  return {
    load,
    render,
    reset() {
      generation++;
      rows = [];
      busy = false;
      message = "";
      failed = false;
      root.replaceChildren();
    },
  };
}
