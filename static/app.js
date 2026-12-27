"use strict";
const $ = (id) => document.getElementById(id);
const pageSize = 5;
const money = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const count = new Intl.NumberFormat("zh-CN");
let dataset,
  selected,
  currentPage,
  explanations,
  sharedQuotaExhausted = false,
  quotaRequest = 0,
  dataRequest = 0,
  importSession = 0;

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}
async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error(window.onlineDemo ? "连接线上服务失败，请稍后重试。" : "连接本机程序失败，请检查启动窗口后重试。");
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || "请求失败，请重试。");
    error.code = result.code;
    throw error;
  }
  return result;
}
function note(id, message) {
  $(id).textContent = message;
  $(id).hidden = !message;
}
async function refreshSharedQuota() {
  const ticket = ++quotaRequest;
  const label = $("shared-quota");
  try {
    const { remaining, limit } = await request("/api/quota");
    if (ticket !== quotaRequest) return;
    sharedQuotaExhausted = remaining === 0;
    label.textContent = `共享剩余 ${remaining} / ${limit} 次`;
    if (explanations) renderDetails();
  } catch {
    if (ticket === quotaRequest) label.textContent = "共享额度暂不可查询";
  }
}
function renderDetails() {
  const row = selected;
  $("detail-body").hidden = !row;
  $("empty").hidden = !!row;
  $("detail-id").textContent = row ? row.id : "";
  $("detail-id").hidden = !row;
  if (!row) return;
  $("detail-time").textContent = row.time;
  $("detail-amount").textContent = money.format(row.amount);
  $("badges").replaceChildren(
    ...row.rules.map((rule) => element("span", rule, "tag")),
  );
  const state = explanations.get(row.id) || {};
  const online = window.onlineDemo;
  $("model").textContent = state.model || "";
  $("explanation").textContent =
    state.text ||
    state.error ||
    (state.pending
      ? "正在向 DeepSeek 请求解释…"
      : sharedQuotaExhausted
        ? "全站共享额度已用完。你可以使用自己的 DeepSeek API Key 继续生成。"
        : online?.description || "生成时，仅将本笔交易的时间、金额和命中规则发送给 DeepSeek。");
  $("generate").hidden = !!state.text && !online;
  const replay = $("replay");
  if (replay) replay.hidden = !online?.matchesSample(row, dataset);
  $("generate").disabled = !!state.pending || sharedQuotaExhausted;
  const personalKeyButton = $("use-personal-key");
  if (personalKeyButton) personalKeyButton.disabled = !!state.pending;
  if (replay) replay.disabled = !!state.pending;
  $("generate").textContent = state.pending
    ? "正在生成…"
    : sharedQuotaExhausted
      ? "共享额度已用完"
      : state.error
      ? "重试 AI 解释 ↗"
      : "生成 AI 解释 ↗";
}
function renderQueue() {
  const rows = dataset.rows;
  const start = currentPage * pageSize,
    end = Math.min(start + pageSize, rows.length);
  const body = $("rows");
  body.replaceChildren();
  for (const row of rows.slice(start, end)) {
    const tr = element("tr");
    tr.classList.toggle("active", row === selected);
    const action = element("td", undefined, "action"),
      button = element("button", "查看");
    button.setAttribute("aria-label", "查看 " + row.id);
    button.setAttribute("aria-pressed", String(row === selected));
    button.onclick = () => {
      selected = row;
      renderQueue();
      renderDetails();
      const buttons = [...body.querySelectorAll("button")];
      buttons
        .find((item) => item.getAttribute("aria-pressed") === "true")
        ?.focus({ preventScroll: true });
    };
    action.append(button);
    tr.append(
      element("td", row.id),
      element("td", row.time),
      element("td", money.format(row.amount), "number"),
      action,
    );
    body.append(tr);
  }
  if (!rows.length) {
    const tr = element("tr"),
      td = element("td", "本批交易均未命中筛查规则。", "empty");
    td.colSpan = 4;
    tr.append(td);
    body.append(tr);
  }
  $("range").textContent = rows.length
    ? `显示第 ${start + 1}–${end} 笔`
    : "显示 0 笔";
  $("page").textContent =
    `${currentPage + 1} / ${Math.max(1, Math.ceil(rows.length / pageSize))}`;
  $("prev").disabled = !currentPage;
  $("next").disabled = end >= rows.length;
}
function turnPage(offset) {
  currentPage += offset;
  selected = dataset.rows[currentPage * pageSize];
  renderQueue();
  renderDetails();
}
function display(data, source, isSample) {
  dataset = { ...data, isSample };
  selected = data.rows[0];
  currentPage = 0;
  explanations = new Map();
  $("total").textContent = count.format(data.total);
  $("flagged").textContent = count.format(data.rows.length);
  $("rate").textContent = ((100 * data.rows.length) / data.total).toFixed(2);
  $("source").textContent = source;
  $("source").title = source;
  $("reset").hidden = isSample;
  $("size").textContent = "共 " + data.rows.length + " 笔";
  const scale = Math.max(1, ...Object.values(data.counts));
  $("bars").replaceChildren(
    ...Object.entries(data.counts).map(([name, value]) => {
      const row = element("div", undefined, "bar-row"),
        track = element("div", undefined, "track");
      const fill = element("i");
      fill.style.width = (100 * value) / scale + "%";
      track.append(fill);
      row.append(element("span", name), track, element("strong", value));
      return row;
    }),
  );
  note("alert", "");
  renderQueue();
  renderDetails();
}
async function showSample() {
  const ticket = ++dataRequest;
  try {
    const data = await request("/api/sample");
    if (ticket === dataRequest) display(data, "课程交易数据", true);
  } catch (e) {
    if (ticket === dataRequest) note("alert", e.message);
  }
}
async function generateExplanation(apiKey) {
  const cache = explanations,
    row = selected;
  cache.set(row.id, { pending: true });
  renderDetails();
  try {
    const result = await request("/api/explain", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
      },
      body: JSON.stringify({ time: row.time, amount: row.amount }),
    });
    cache.set(row.id, result);
  } catch (e) {
    if (e.code === "shared_quota_exhausted") sharedQuotaExhausted = true;
    cache.set(row.id, { error: e.message });
  }
  renderDetails();
  if (!apiKey && window.onlineDemo) refreshSharedQuota();
}
$("generate").onclick = () => generateExplanation();
if ($("key-form")) {
  refreshSharedQuota();
  window.addEventListener("focus", refreshSharedQuota);
  $("use-personal-key").onclick = () => $("key-dialog").showModal();
  $("key-form").addEventListener("submit", (event) => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    const input = $("personal-key");
    const apiKey = input.value;
    input.value = "";
    $("key-dialog").close();
    generateExplanation(apiKey);
  });
  $("key-dialog").addEventListener("close", () => $("key-form").reset());
}
$("prev").onclick = () => turnPage(-1);
$("next").onclick = () => turnPage(1);
$("reset").onclick = showSample;
$("import").onclick = () => {
  $("file").value = "";
  note("import-error", "");
  $("dialog").showModal();
};
$("dialog").addEventListener("close", () => {
  importSession++;
  $("confirm").disabled = false;
});
$("confirm").onclick = async () => {
  const file = $("file").files[0];
  if (!file || file.size > 4 * 1024 * 1024)
    return note(
      "import-error",
      file ? "文件超过 4 MiB。" : "请先选择一个 CSV 文件。",
    );
  const session = importSession;
  $("confirm").disabled = true;
  note("import-error", "");
  try {
    const data = await request("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    if (session === importSession) {
      dataRequest++;
      display(data, file.name, false);
      $("dialog").close();
    }
  } catch (e) {
    if (session === importSession) note("import-error", e.message);
  } finally {
    if (session === importSession) $("confirm").disabled = false;
  }
};
if ($("replay")) $("replay").onclick = () => {
  if (!selected || !window.onlineDemo.matchesSample(selected, dataset)) return;
  explanations.set(selected.id, window.onlineDemo.record);
  renderDetails();
};
showSample();
