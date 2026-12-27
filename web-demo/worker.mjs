const NIGHT = "凌晨交易";
const LARGE = "大额交易";
const limit = 500;
const maxBytes = 4 * 1024 * 1024;

function evaluate(time, amount) {
  const clock = /^([0-9]{1,2})(?::([0-9]{2}))?$/.exec(time);
  if (!clock || Number(clock[1]) > 23 || Number(clock[2] || 0) > 59) {
    throw new Error("交易时间应为 00:00 至 23:59。");
  }
  if (!/^[0-9]{1,12}(\.[0-9]{1,2})?$/.test(amount)) {
    throw new Error("amount 应为非负人民币金额，最多 12 位整数、2 位小数。");
  }
  const rules = [];
  if (Number(clock[1]) < 5) rules.push(NIGHT);
  if (Number(amount) > 10000) rules.push(LARGE);
  return {time: clock[1].padStart(2, "0") + ":" + (clock[2] || "00"),
    amount: Number(amount).toFixed(2), rules};
}

function* csvRecords(text) {
  let i = 0;
  while (i < text.length) {
    const row = [];
    for (;;) {
      let cell = "";
      if (text[i] === '"') {
        i++;
        for (;;) {
          if (i >= text.length) throw new Error("CSV 引号未闭合。");
          if (text[i] !== '"') cell += text[i++];
          else if (text[++i] === '"') cell += text[i++];
          else break;
        }
        if (i < text.length && !",\r\n".includes(text[i])) throw new Error("CSV 引号格式错误。");
      } else {
        const start = i;
        while (i < text.length && !",\r\n".includes(text[i])) i++;
        cell = text.slice(start, i);
      }
      row.push(cell.trim());
      if (text[i] !== ",") break;
      i++;
    }
    if (text[i] === "\r") i++;
    if (text[i] === "\n") i++;
    yield row;
  }
}

function screen(text) {
  const parser = csvRecords(text);
  const keys = ["txn_id", "txn_hour", "amount"];
  const header = parser.next().value || [];
  const positions = keys.map(key => {
    if (header.filter(value => value === key).length !== 1) throw new Error("表头必须有且仅有一列 " + key + "。");
    return header.indexOf(key);
  });
  const ids = new Set();
  const rows = [];
  const counts = {[NIGHT]: 0, [LARGE]: 0};
  let line = 1;
  for (const record of parser) {
    line++;
    if (record.every(value => !value)) continue;
    try {
      if (record.length !== header.length) throw new Error("列数与表头不一致。");
      const [id, time, amount] = positions.map(i => record[i]);
      if (!id || id.length > 64 || ids.has(id)) throw new Error("交易编号为空、超过 64 字或在表中重复。");
      const details = evaluate(time, amount);
      ids.add(id);
      if (ids.size > 20000) throw new Error("每次最多导入 20000 笔。");
      if (details.rules.length) rows.push({id, ...details});
      for (const rule of details.rules) counts[rule]++;
    } catch (error) {
      throw new Error("第 " + line + " 行：" + error.message);
    }
  }
  if (!ids.size) throw new Error("文件没有交易记录。");
  return {total: ids.size, rows, counts};
}

const json = (value, status = 200) => Response.json(value, {status, headers: {"Cache-Control": "no-store"}});
const failure = (error, status) => json({error}, status);

async function setupQuota(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS quota (id INTEGER PRIMARY KEY, used INTEGER NOT NULL)").run();
}

async function quotaStatus(env) {
  if (!env.DB || !env.DEEPSEEK_API_KEY) return failure("共享额度暂不可查询。", 503);
  try {
    await setupQuota(env.DB);
    const row = await env.DB.prepare("SELECT used FROM quota WHERE id = 1").first();
    return json({remaining: Math.max(0, limit - (row?.used ?? 0)), limit});
  } catch {
    return failure("共享额度暂不可查询。", 503);
  }
}

async function model(evidence, env, personalKey) {
  const apiKey = personalKey || env.DEEPSEEK_API_KEY;
  if (!apiKey || (!personalKey && !env.DB)) return failure("线上解释服务暂未配置。可查看 T0007 的历史回复。", 503);
  try {
    if (!personalKey) {
      await setupQuota(env.DB);
      await env.DB.prepare("INSERT OR IGNORE INTO quota VALUES (1, 0)").run();
      const reservation = await env.DB.prepare("UPDATE quota SET used = used + 1 WHERE id = 1 AND used < ? RETURNING used")
        .bind(limit).first();
      if (!reservation) return json({
        error: "全站共享额度已用完。你可以使用自己的 DeepSeek API Key 继续生成。",
        code: "shared_quota_exhausted",
      }, 429);
    }
    const result = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {"Content-Type": "application/json", Authorization: "Bearer " + apiKey},
      signal: AbortSignal.timeout(35000),
      body: JSON.stringify({model: "deepseek-flash", max_tokens: 320, thinking: {type: "disabled"}, messages: [
        {role: "system", content: "用两句中文解释交易时间和金额如何命中对应规则（凌晨为00:00至05:00前，大额为严格超过10000元），并给出一项人工核对建议。只使用传入证据，不推测身份、用途或欺诈概率。"},
        {role: "user", content: JSON.stringify(evidence)},
      ]}),
    });
    if (personalKey) {
      if (result.status === 401 || result.status === 403) return failure("DeepSeek 未接受该 API Key，请检查后重试。", 401);
      if (result.status === 402) return failure("DeepSeek 账户余额不足。", 402);
      if (result.status === 429) return failure("DeepSeek 请求受限，请稍后重试。", 429);
    }
    if (!result.ok) return failure("DeepSeek 暂未返回解释。可查看 T0007 的历史回复。", 502);
    const choice = (await result.json()).choices?.[0];
    if (choice?.finish_reason !== "stop" || !choice.message?.content?.trim()) {
      return failure("模型没有返回完整解释。", 502);
    }
    return json({text: choice.message.content.trim(), model: "deepseek-flash"});
  } catch {
    return failure("暂时无法生成在线解释。可查看 T0007 的历史回复。", 503);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET") {
      if (url.pathname === "/api/sample") return json(screen(assets["/sample.csv"][0]));
      if (url.pathname === "/api/quota") return quotaStatus(env);
      const asset = assets[url.pathname];
      return asset ? new Response(asset[0], {headers: {"Content-Type": asset[1], "X-Content-Type-Options": "nosniff"}})
        : new Response("Not found", {status: 404});
    }
    if (request.method !== "POST" || !["/api/import", "/api/explain"].includes(url.pathname)) return failure("请求不存在。", 404);
    const origin = request.headers.get("Origin");
    if (origin !== url.origin) return failure("请在应用页面内操作。", 403);
    const importing = url.pathname === "/api/import";
    const expected = importing ? "application/octet-stream" : "application/json";
    if (request.headers.get("Content-Type")?.split(";")[0] !== expected) return failure("请求格式不正确。", 415);
    const reader = request.body?.getReader();
    const bytes = new Uint8Array(importing ? maxBytes : 2048);
    let size = 0;
    if (!reader) return failure("请求为空。", 400);
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        if (size + value.byteLength > bytes.length) {
          await reader.cancel();
          return failure("文件或请求超过大小限制。", 413);
        }
        bytes.set(value, size);
        size += value.byteLength;
      }
      const raw = bytes.subarray(0, size);
      let text;
      try { text = new TextDecoder("utf-8", {fatal: true}).decode(raw); }
      catch { text = new TextDecoder("gb18030", {fatal: true}).decode(raw); }
      if (importing) return json(screen(text));
      const input = JSON.parse(text);
      if (typeof input?.time !== "string" || typeof input.amount !== "string") return failure("交易字段不完整。", 400);
      const authorization = request.headers.get("Authorization");
      let personalKey;
      if (authorization !== null) {
        personalKey = /^Bearer ([A-Za-z0-9_-]{1,256})$/.exec(authorization)?.[1];
        if (!personalKey) return failure("DeepSeek API Key 格式有误。", 400);
      }
      const evidence = evaluate(input.time, input.amount);
      return evidence.rules.length ? model(evidence, env, personalKey) : failure("这笔交易未命中筛查规则。", 400);
    } catch (error) {
      return failure(error.message, 400);
    }
  },
};
