import {readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync} from "node:fs";

const read = (file) => readFileSync(file, "utf8");
const sampleRecord = JSON.parse(read("web-demo/t007.json"));
sampleRecord.model += " · 历史回复";
const config = `window.onlineDemo = {
  description: "点击生成会把本笔交易的时间、金额和命中规则发送给 DeepSeek。默认使用全站共享的 500 次额度，也可随时使用自己的 DeepSeek API Key。",
  record: ${JSON.stringify(sampleRecord)},
  matchesSample: (row, dataset) => dataset.isSample && row.id === "T0007" && row.time === "03:00" && row.amount === "37924.27"
};\n`;

const html = read("static/index.html").replace(
  /(<button\s+id="generate"[\s\S]*?<\/button>)/,
  '$1 <span id="shared-quota" role="status">正在查询共享额度…</span> <button id="use-personal-key">使用自己的 API Key</button> <button id="replay" hidden>查看 T0007 历史回复</button>',
).replace("</body>", `
    <dialog id="key-dialog" aria-labelledby="key-title">
      <form id="key-form" method="dialog" autocomplete="off">
        <h2 id="key-title">使用自己的 DeepSeek API Key</h2>
        <p>密钥经本站转发给 DeepSeek，仅用于本次生成，费用计入你的 DeepSeek 账户。</p>
        <label for="personal-key">DeepSeek API Key</label>
        <input id="personal-key" type="password" autocomplete="off"
          required maxlength="256" pattern="[A-Za-z0-9_\\-]+" autofocus />
        <div class="modal-actions">
          <button type="submit" value="generate" class="primary">生成解释</button>
          <button type="submit" value="cancel" formnovalidate>取消</button>
        </div>
      </form>
    </dialog>
  </body>`);
if (!html.includes('id="replay"')) throw new Error("Explanation button missing");
const assets = {
  "/": [html, "text/html; charset=utf-8"],
  "/style.css": [read("static/style.css"), "text/css; charset=utf-8"],
  "/app.js": [config + read("static/app.js"), "text/javascript; charset=utf-8"],
  "/sample.csv": [read("data/transactions.csv"), "text/csv; charset=utf-8"],
};
mkdirSync("dist/server", {recursive: true});
if (existsSync(".openai/hosting.json")) {
  mkdirSync("dist/.openai", {recursive: true});
  copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
} else {
  console.warn("No Sites hosting configuration found. Building the Worker only.");
}
writeFileSync("dist/server/index.js", "const assets = " + JSON.stringify(assets) + ";\n" + read("web-demo/worker.mjs"));
