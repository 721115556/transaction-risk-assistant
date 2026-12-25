# 交易风险解释助手

给学习交易复核的同学使用的本机网页应用。导入一张交易 CSV，就能看到哪些交易发生在凌晨、哪些金额超过 1 万元。点选一笔交易可核对时间、金额与命中规则，点击「生成 AI 解释」可请 DeepSeek 给出复核理由和一项人工核实建议。

![交易看板，课程数据 1,060 笔，15 笔待复核](report/01-overview.png)

## 公开网页

[打开交易风险解释助手](https://transaction-risk-assistant-721115556.xf362937-1333.chatgpt.site)。可直接导入 CSV、查看 T0007 的历史回复，也可在线生成新解释。全站共用 500 次模型请求额度。自己运行项目仍可使用自己的 DeepSeek 密钥。公开版由 Sites Worker 提供服务，部署代码在 `web-demo/`。

## 安装与运行

安装 Python 3.9 或更新版本，然后下载并解压本仓库，或执行：

```sh
git clone https://github.com/721115556/transaction-risk-assistant.git
cd transaction-risk-assistant
python app.py --open
```

程序只用 Python 标准库，无需安装依赖。Windows 也可双击「启动助手.cmd」。macOS 或 Linux 如使用 `python3`，把上述命令的 `python` 改为 `python3`。浏览器打开 <http://127.0.0.1:8765>，关闭服务可在终端按 Ctrl+C。端口已占用时运行 `python app.py --port 8766 --open`。

## 启用大模型

在启动服务的终端设置环境变量 `DEEPSEEK_API_KEY`，然后启动或重启程序。已有该变量时可直接启动。以下 Windows PowerShell 命令会弹出隐藏输入提示，输入自己的 API 密钥：

```powershell
$keyInput = Read-Host "DeepSeek API key" -AsSecureString
$env:DEEPSEEK_API_KEY = [Net.NetworkCredential]::new('', $keyInput).Password
python app.py --open
```

macOS / Linux 的 Bash 可运行：

```bash
read -rs -p 'DeepSeek API key: ' DEEPSEEK_API_KEY
export DEEPSEEK_API_KEY
python3 app.py --open
```

模型为 `deepseek-flash`。点击生成时，后端只提交当前记录的时间、金额及命中规则。交易编号、整张表和其他列留在本机。导入 CSV 或点击「查看」只会更新本地看板。缺少密钥、余额不足或网络中断时，页面显示原因，仍可查看规则证据。参见 [DeepSeek 接口说明](https://api-docs.deepseek.com/)。

## 演示

1. 打开首页，默认加载老师发的 1,060 笔课程交易，其中 15 笔待复核，占 1.42%。15 笔同时命中两条规则。
2. 点 T0007 的「查看」。03:00、37,924.27 元同时命中两条规则。导入 data/simulated.csv 可查看只命中大额规则的 T018。
3. 点「生成 AI 解释」，对照页面上的时间和金额检查模型输出。切换到其他交易再切回，可在当前数据批次内重看已生成的解释。
4. 点「导入交易表」选择 CSV。成功后全部统计一起更新；格式错误会显示行号。点「恢复示例」可返回课程数据。

## 数据与筛查口径

默认文件来自老师发的课程交易表，只保留筛查所需的三列。设计稿上的 100 笔模拟数据可另行导入。导入数据必须包含 `txn_id`、`txn_hour` 和 `amount`，支持课程八列格式。规则、文件上限和两份数据的区别见 [数据说明](data/README.md)。

## 验证与局限

在项目根目录运行 `python -m unittest discover -s tests -v`。测试覆盖规则边界、交叉命中、错误行、空列表以及额外标签列。报告含运行截图、现场导入的统计和实际复测案例。

规则只按交易时间和金额初筛，会漏掉白天的小额异常交易，也会提示正常的大额交易。模型只看到两项观测数据和对应规则，无法核实交易是否经本人授权。最终处置需要人工核实。

[期末大作业报告](report/报告.md) · [MIT 许可证](LICENSE)
