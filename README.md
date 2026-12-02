# 思考守门 / Thinking guard

一个 DeepSeek Harness 插件：把「AI 直接替你思考」改成「AI 陪你思考」。

练习模式开启后，助手不再直接给完整解答，而是先要一句你的尝试、一次只给一级提示、并在你要求时校验某一步而不告诉你答案。

> 这是一个**教学实验**，没有经过安全审计。它运行在 DSH 的 Host 进程里，装它需要 **Full access（完全访问）**。请先读完「权限与数据」再决定是否安装。

## 安装

```bash
git clone https://github.com/shanhai0523/dsh-tutor-mode.git
plugin_manager install_bundle  <克隆下来的目录绝对路径>
```

或在 DSH 的**设置 → 插件 → 添加插件**里选择该目录。安装会执行 pnpm 装配并把插件行写进当前 profile，**对所有会话生效**；不需要重启。

卸载：`plugin_manager remove_bundle dsh-tutor-mode`，或在插件页禁用。

## 用法

| 入口 | 用法 |
|---|---|
| `/tutor` 命令 | `/tutor on`、`off`、`status`、`hard`、`soft`、`review` — 直接执行，不进模型 |
| `tutor_mode` 工具 | 参数 `action` 同上；由助手调用 |
| `tutor_check` 工具 | `problem` + `step`，只回「对 / 偏 / 错」与定位词 |

三档强度：

| 档 | 未写尝试的短消息 | 你看到 |
|---|---|---|
| 关（默认） | 正常回答 | 无差别 |
| 软 `on` / `soft` | 注入强制提示 | 一句「先写你的尝试」 |
| 硬 `hard` | 第一次提醒，再犯整步拒绝 | 第一句是提示，第二句起什么都没有 |
| 评审 `review` | 不拦，直接当完整解答检查 | 小错给改法，大问题只给一步提示 |

## 什么会被拦

**短于 40 字、且没有任何求助或工具信号**的消息。以下任一命中即放行：

- 长度 ≥ 40 字
- 行首标记：`尝试:` `我试:` `我猜:` `思路:` `我的思路:` `卡在:` `我的答案:` `我的解法:`
- 命令：含 `练习模式` / `导师模式` / `tutor_mode`
- 工具活：`翻译` `总结` `概括` `改写` `润色` `排版` `格式化` `转成` `读一下` `念一下`
- 要提示：`提示` `下一步` `卡住` `卡了` `不会` `没思路` `没头绪` `从哪开始` `怎么开始` `方向` `接着`
- 复核：`有没有缺漏` `检查` `复核` `对不对` `帮我看看`

判据是长度和关键词，**不是语义**，一定会误判。

## 权限与数据

- 插件注册两个工具、一条命令、一段提示词；挂 `agent/pre-step` 钩子拦截步进。
- 本地数据只写在 `~/.dsh/tutor/`：
  - `state.json`：哪些会话开着练习模式
  - `log.jsonl`：`boot` / `mode` / `gate` / `check` 事件。**`gate` 事件会记录被拦消息的前 60 个字**
- **不上传任何数据**，不联网，除模型调用外没有外部请求。
- 没有第三方依赖，只 import 三个 Node 内置模块。

## 限制

- 判据粗糙，长消息一律放行，短消息才拦。
- 软档是提示词约束，不是物理隔离；硬档是物理拦截，但完全静默。
- `tutor_check` 是一次独立的模型判定，会错；`ok` 不等于真对。它只对可验证题有用，证明题、写作、方案设计没有 oracle。
- 挡不住使用者开另一个窗口。
- 插件依赖 DSH 的 `agent/pre-step`、`systemPrompt.section`、`commands.register` 等接口，**这些不是稳定公开 API**，DSH 升级后可能失效。已知可用的测试环境：Desktop 0.2.2（内含 CLI 0.2.2-rc.5）。发布到包管理器前建议补 `engines.dsh` 版本区间，安装时即可拦截不兼容版本。
- 同一条上下文里已经说过的“导师约定”撤不回来，关闭模式只撤注入、不撤历史。想彻底干净请开新会话。

## 许可

MIT，见 [LICENSE](LICENSE)。

## 说明

- 代码主要由 AI 协作生成。
- 设计参考了以下公开研究，仅引用结论，未复制其图表或文字：
  - Bastani et al., *Generative AI without guardrails can harm learning*, PNAS 2025
  - Kestin et al., *AI tutoring outperforms in-class active learning*, 2024
- 本项目与 OpenAI、Anthropic、DeepSeek 均无关联，未使用其商标或代码。
