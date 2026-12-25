import {readFileSync, writeFileSync, mkdirSync, copyFileSync} from "node:fs";

const read = (file) => readFileSync(file, "utf8");
const sampleRecord = JSON.parse(read("web-demo/t007.json"));
sampleRecord.model += " · 历史回复";
const config = `window.onlineDemo = {
  description: "点击生成会把本笔交易的时间、金额和命中规则发送给 DeepSeek。全站限 500 次，也可查看 T0007 历史回复。",
  record: ${JSON.stringify(sampleRecord)},
  matchesSample: (row, dataset) => dataset.isSample && row.id === "T0007" && row.time === "03:00" && row.amount === "37924.27"
};\n`;

const html = read("static/index.html").replace(
  /(<button\s+id="generate"[\s\S]*?<\/button>)/,
  '$1 <button id="replay" hidden>查看 T0007 历史回复</button>',
);
if (!html.includes('id="replay"')) throw new Error("Explanation button missing");
const assets = {
  "/": [html, "text/html; charset=utf-8"],
  "/style.css": [read("static/style.css"), "text/css; charset=utf-8"],
  "/app.js": [config + read("static/app.js"), "text/javascript; charset=utf-8"],
  "/sample.csv": [read("data/transactions.csv"), "text/csv; charset=utf-8"],
};
mkdirSync("dist/server", {recursive: true});
mkdirSync("dist/.openai", {recursive: true});
copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
writeFileSync("dist/server/index.js", "const assets = " + JSON.stringify(assets) + ";\n" + read("web-demo/worker.mjs"));
