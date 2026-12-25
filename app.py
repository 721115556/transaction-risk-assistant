"""Run the single-user transaction review dashboard on localhost."""
import argparse
import json
import os
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from risk import evaluate, screen


ROOT = Path(__file__).resolve().parent
MAX_BYTES = 4 * 1024 * 1024
MODEL = "deepseek-flash"
ASSETS = {
    "/": ("static/index.html", "text/html; charset=utf-8"),
    "/style.css": ("static/style.css", "text/css; charset=utf-8"),
    "/app.js": ("static/app.js", "text/javascript; charset=utf-8"),
    "/sample.csv": ("data/transactions.csv", "text/csv; charset=utf-8"),
}


class ModelError(Exception):
    pass


def explain(evidence):
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        raise ModelError("请在启动程序的终端设置 DEEPSEEK_API_KEY 后重新启动，再生成解释。")
    prompt = (
        "你帮助初学风控的学生复核课程样例。只根据这笔交易的时间、人民币金额和命中规则，"
        "用两句简短中文作答。第一句核对具体数值与对应规则（凌晨为00:00至05:00前，"
        "大额为严格超过10000元）。第二句给出一项可以执行的人工核实建议。"
        "不推测客户身份、历史、渠道、用途或频率，不计算欺诈概率，不断定欺诈。纯文本。"
    )
    body = {"model": MODEL, "messages": [
        {"role": "system", "content": prompt},
        {"role": "user", "content": json.dumps(evidence, ensure_ascii=False)}
    ], "thinking": {"type": "disabled"}, "max_tokens": 320, "stream": False}
    req = Request("https://api.deepseek.com/chat/completions", method="POST",
                  headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
                  data=json.dumps(body).encode())
    try:
        with urlopen(req, timeout=35) as response:
            reply = json.load(response)
        choice = reply["choices"][0]
        result = choice["message"]["content"]
        if choice.get("finish_reason") != "stop" or not isinstance(result, str) or not result.strip():
            raise ModelError("模型未返回完整解释，请稍后重试。")
        return {"text": result.strip(), "model": MODEL}
    except HTTPError as error:
        reason = {401: "密钥未通过验证", 402: "账户余额不足", 429: "接口繁忙，请稍后重试"}
        raise ModelError(reason.get(error.code, f"模型服务返回 HTTP {error.code}")) from None
    except (URLError, TimeoutError, OSError, ValueError, KeyError, IndexError, TypeError):
        raise ModelError("暂时无法取得模型解释，请检查网络并重试。") from None


class Handler(BaseHTTPRequestHandler):
    def send_data(self, status, mime, data):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, status, data):
        self.send_data(status, "application/json; charset=utf-8",
                       json.dumps(data, ensure_ascii=False).encode())

    def do_GET(self):
        if self.path == "/api/sample":
            sample = screen((ROOT / "data/transactions.csv").read_bytes())
            self.send_json(200, sample)
        elif self.path in ASSETS:
            name, mime = ASSETS[self.path]
            self.send_data(200, mime, (ROOT / name).read_bytes())
        else:
            self.send_error(404)

    def do_POST(self):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        origin = self.headers.get("Origin")
        if self.headers.get("Host") not in hosts or (origin and origin not in {"http://" + h for h in hosts}):
            return self.send_json(403, {"error": "请在本机应用页面内操作。"})
        types = {"/api/import": "application/octet-stream", "/api/explain": "application/json"}
        if self.path not in types:
            return self.send_error(404)
        if self.headers.get_content_type() != types[self.path]:
            return self.send_json(415, {"error": "请求的数据格式不正确。"})
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_BYTES:
                return self.send_json(413, {"error": "文件为空或超过 4 MiB。"})
            body = self.rfile.read(length)
            if self.path == "/api/import":
                return self.send_json(200, screen(body))
            fields = json.loads(body)
            if not isinstance(fields, dict) or not all(isinstance(fields.get(k), str) for k in ("time", "amount")):
                raise ValueError("交易字段不完整。")
            evidence = evaluate(fields["time"], fields["amount"])
            if not evidence["rules"]:
                raise ValueError("该笔交易没有命中筛查规则。")
            self.send_json(200, explain(evidence))
        except ValueError as error:
            self.send_json(400, {"error": str(error)})
        except ModelError as error:
            self.send_json(503, {"error": str(error)})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="交易风险解释助手")
    parser.add_argument("--open", action="store_true", help="打开默认浏览器")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        sys.exit("无法监听本机端口。请关闭已开的实例，或运行 python app.py --port 8766 --open。")
    url = f"http://127.0.0.1:{server.server_port}"
    print(f"交易风险解释助手  {url}  （按 Ctrl+C 退出）", flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
