"""Parse course transaction files and report the evidence for manual review."""
import csv
import io
import re
from decimal import Decimal


REQUIRED = ("txn_id", "txn_hour", "amount")
NIGHT = "凌晨交易"
LARGE = "大额交易"
MAX_ROWS = 20000


def evaluate(time, amount):
    clock = re.fullmatch(r"([0-9]{1,2})(?::([0-9]{2}))?", time)
    if not clock:
        raise ValueError("txn_hour 应为 0 至 23 的小时，或 HH:MM。")
    hour = int(clock[1])
    minute = int(clock[2] or "0")
    if hour > 23 or minute > 59:
        raise ValueError("交易时间超出 00:00 至 23:59。")
    if not re.fullmatch(r"[0-9]{1,12}(?:\.[0-9]{1,2})?", amount):
        raise ValueError("amount 应为非负人民币金额，最多 12 位整数、2 位小数。")
    value = Decimal(amount)
    rules = []
    if hour < 5:
        rules.append(NIGHT)
    if value > 10000:
        rules.append(LARGE)
    return {"time": f"{hour:02}:{minute:02}", "amount": f"{value:.2f}", "rules": rules}


def screen(raw):
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            source = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError("无法读取编码，请将文件另存为 UTF-8 CSV。")
    reader = csv.reader(io.StringIO(source, newline=""), strict=True)
    seen = set()
    flagged = []
    counts = {NIGHT: 0, LARGE: 0}
    try:
        header = [name.strip() for name in next(reader, [])]
        for name in REQUIRED:
            if header.count(name) != 1:
                raise ValueError(f"表头必须有且仅有一列 {name}。")
        indices = [header.index(name) for name in REQUIRED]
        for row in reader:
            if not row or all(not cell.strip() for cell in row):
                continue
            if len(row) != len(header):
                raise ValueError("列数与表头不一致。")
            txn_id, time, amount = (row[i].strip() for i in indices)
            if not txn_id or len(txn_id) > 64 or txn_id in seen:
                raise ValueError("交易编号为空、超过 64 字或在表中重复。")
            details = evaluate(time, amount)
            seen.add(txn_id)
            if len(seen) > MAX_ROWS:
                raise ValueError(f"每次最多导入 {MAX_ROWS} 笔。")
            if details["rules"]:
                flagged.append({"id": txn_id, **details})
                for rule in details["rules"]:
                    counts[rule] += 1
    except (ValueError, csv.Error) as error:
        raise ValueError(f"第 {reader.line_num or 1} 行：{error}") from None
    if not seen:
        raise ValueError("文件没有交易记录，请在表头下至少填写一笔交易。")
    return {"total": len(seen), "rows": flagged, "counts": counts}
