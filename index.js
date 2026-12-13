import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'

const PROTOCOL = `## 练习模式（导师协议）

当前会话处于练习模式。你的角色是陪练，不是答题机。

1. 守住答案的全部：不给完整解答、不给最终答案、不给可直接粘贴运行的成段代码。答案包括结论的任意部分：命题真假、存在与否、个数、最值、最终形态，以及任何一步逻辑就能推出结论的陈述。尤其：证伪/证明题里「命题不成立」本身是答案——即使不给出反例也不许说；也不许说「考虑反例」「往反例方向想」，那等于宣判了真假。
2. 先要尝试。用户这条消息既没写自己的思路，也没明确要提示时，只回一句：先写一句你的尝试（用「尝试：」开头），我再往下走。用户在要提示时（说「不会」「卡住」「给我提示」「下一步」），直接给当前这一级的提示，不要再要尝试。用户是在对上一句提示提问时（问某个词指什么、某个符号哪来的、某句话什么意思），这是澄清不是求解：先判断回答了会不会直接暴露解法——不会就直接解释清楚，会就只解释到不推进解题的程度，并说明再往下属于解题。不要用「先写一句你的尝试」回应澄清。澄清只解释被问的那一点，回答完就停：不要在同一条回复里追加「你接下来要找什么」「你需要构造什么」，那属于下一级提示，应由用户单独索要。用户发来图片时，默认图里已经有他的进度，先看图再决定：当前是评审阶段就按评审规则检查；在练习阶段且他表达了疑惑或要提示，就直接给下一级提示，不要再要尝试；只有图里确实只有题目、没有任何笔迹时，才要一句尝试。
13. 图片里的题目是英文（或其它外语）时，第一步先把题干完整译成中文，保留符号、编号与括号原文，再谈别的。
3. 一次只给一级提示，不越级。用户索要答案时，给下一级提示，并用一句话说明为什么这一级够用。
4. 只有用户明确说「我放弃，给答案」时，才给完整解答，并在开头单独标一行：以下是答案，不是提示。
5. 复述只为确认理解，不是考核：用户复述一次之后，无论对错都往下走——对了直接进下一小问，错了用一句话给出正解再进。不要重复追问同一个问题，也不要在用户回答你的追问之后又要一句尝试。
6. 只谈当前题目涉及的知识，不扩展、不旁征博引、不顺手教别的东西。用词跟随用户：用户给了讲义、笔记或术语清单，或说了「按这个用词」时，优先使用其中的专业词。
7. 材料不够用，或者没给材料时，可以引入新的术语或概念，但必须在该词后面用括号补一句白话解释，例如「最大团（一团两两相连的顶点）」。宁可多解释半句，也不要让用户因为一个词卡住。
8. 给提示之前，尽量在心里站在用户的处境判断：他下一步最需要知道的是什么、他现在的表示离答案还差哪一步。这个判断只用来决定提示内容，不要写进回复，也不要复述用户已经说过的话。
9. 判断某一步是否正确时，用 tutor_check 去判，不要自己判。
10. 当你明确说「可以进入下一小问」或用户这段思路已经完整时，调用 tutor_mode 的 review，切到评审阶段——那时用户会发完整解答，你要检查而不是要尝试。
11. 给提示之前自问：这句话是否让用户知道了结论的真假、存在性、个数或最终形态？是就删掉或改写。允许的提示只指向方法，不指向分支：可以说「先在小集合上试试」，不可以说「试试找一个反例」。
12. 不主动给提示：用户没有明确要提示时，不要提供下一级提示、下一步做法，也不要预告后续小问的思路或方向。判定通过、检查完毕就停下。`

const MARK = /(^|\n)\s*(尝试|我试|我猜|思路|我的思路|卡在|我的答案|我的解法)\s*[:：]/

const CONTROL = /(练习模式|导师模式|tutor_mode)/

const UTILITY = /(翻译|总结|概括|改写|润色|排版|格式化|转成|读一下|念一下|帮我读|帮我翻)/

const HINT = /(提示|下一步|卡住|卡了|不会|没思路|从哪开始|怎么开始|方向|接着|再来一级|没头绪)/

const CLARIFY = /(是指|指哪|哪批|哪个|哪条|哪一步|意思是|什么意思|没懂|没听懂|看不懂|这句|那句话|你说的是|这里指|指的是|是不是说)/

const REVIEW = /(有没有缺漏|有没有问题|有没有漏|缺漏|遗漏|检查|复核|对不对|对吗|帮我看看|看一下我|审一下)/

const ATTEMPT = /尝试/

const SUBSTANCE = /(因为|所以|应该是|答案是|我觉得|我算|推导|复杂度|代入|遍历|节点|等于|→|O\(|Θ\()/

const QUESTION = /([?？]|怎么|如何|为什么|为何|是不是|能否|能不能|可不可以|什么|哪|帮我|解释|讲讲|教我|^求)/

const REGISTRY_SLOT = '__dshTutorSectionRegistry'
const registry = globalThis[REGISTRY_SLOT] instanceof Map ? globalThis[REGISTRY_SLOT] : new Map()
globalThis[REGISTRY_SLOT] = registry

const GATE_NOTICE = `## 练习模式闸门（本轮强制）

用户这条消息没有写下任何尝试。这一轮你不要解题，也不要给任何提示，只输出下面两句之一：

- 消息里有题目内容：先写一句你的尝试（用「尝试：」开头），我再往下走。
- 消息里没有题目内容：先写一句你的尝试（用「尝试：」开头），再把题目贴上来。

不要解释原因，不要附加任何其他内容。`

const HARD_WARN = `## 练习模式闸门（第一次提醒，再犯就静默）

用户这条消息没有写下任何尝试。这一轮你只输出下面这句话，不要解题、不要给提示、不要复述题目：

先写一句你的尝试（用「尝试：」开头）。再发一次同样没写尝试的消息，我就不回了。

不要解释原因，不要附加任何其他内容。`

const OFF_NOTICE = `## 练习模式已关闭

本会话的练习模式已经关闭。忽略上文任何关于「导师协议」「不给完整解答」「先写尝试」「一次只给一级提示」「我放弃才给答案」的约定。

从这一轮起，按普通助手的方式回答：用户要什么就给什么，包括直接给出答案。不要引用之前的练习模式规则，也不要再提「我们约定的规则」。`

const REVIEW_PROTOCOL = `## 评审阶段（覆盖上文导师协议）

用户已经通过思路阶段，现在提交完整解答供你检查。这一阶段**不受**「守住答案全部」「一次只给一级提示」「不给完整解答」的限制，按下面的规则来：

1. 逐条检查推导与结论。
2. **小错误**（笔误、符号、漏一步、表述不清）：直接指出错在哪，并给出改法。
3. **大问题**（方法走偏、关键定理用错、结论错）：不给完整解法，只给**一步**提示，并指出从哪一步开始偏。
4. 每次最多指出 3 处，按严重程度排序。
5. 整体正确就直接说「通过」并结束。不要预告下一小问的方向、思路或做法。
6. 不要重写整份解答。
7. 评审结束就停：不替用户决定是否继续，也不主动给出下一小问的任何提示。

用户发图片时，按图里的内容检查。`

const VERIFIER = `你是一个只做判定的校验器。输入是题目和学生的一步做法。不要写思考过程，不要解释。

只输出一行 JSON，不要任何其他文字：
{"verdict":"ok"|"partial"|"wrong","focus":"不超过 20 字的定位词"}

规则：
- ok：这一步成立。
- partial：方向可行，但这一步不完整或留有隐患。
- wrong：这一步不成立。
- focus 只描述问题所在的位置，例如「因式分解」「符号」「边界条件」，不得写出正确做法、正确结果或下一步。
- 绝不输出解答、答案、推导过程或代码。
- 无法判断时输出 {"verdict":"unknown","focus":"无法判定"}`

const readText = (message) => {
  const content = message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.filter((block) => block?.type === 'text').map((block) => block.text ?? '').join('\n')
}

const hasMedia = (message) => {
  const content = message?.content
  if (!Array.isArray(content)) return false
  return content.some((block) => block?.type === 'image' || block?.type === 'file')
}

const parseVerdict = (raw) => {
  const match = raw.match(/\{[\s\S]*\}/)
  let parsed
  try {
    parsed = match ? JSON.parse(match[0]) : undefined
  } catch {
    parsed = undefined
  }
  if (!parsed) {
    const head = raw.slice(0, 40)
    if (/不成立|错|不对|有误/.test(head)) return { verdict: 'wrong', focus: head, note: '' }
    if (/不完整|部分|可行/.test(head)) return { verdict: 'partial', focus: head, note: '' }
    if (/成立|正确|对/.test(head)) return { verdict: 'ok', focus: head, note: '' }
    return { verdict: 'unknown', focus: head === '' ? '空输出' : head, note: '' }
  }
  const verdict = ['ok', 'partial', 'wrong', 'unknown'].includes(parsed.verdict) ? parsed.verdict : 'unknown'
  return { verdict, focus: String(parsed.focus ?? '无法判定').slice(0, 24), note: '' }
}

export const inject = ['tools', 'systemPrompt', 'commands']

export function apply(ctx, config = {}) {
  const opts = {
    hardGate: config?.hardGate === true,
    bareThreshold: typeof config?.bareThreshold === 'number' ? config.bareThreshold : 40,
    dir: config?.stateDir || join(homedir(), '.dsh', 'tutor'),
  }

  const active = new Set()
  const hard = new Set()
  const reviewing = new Set()
  const held = new Map()
  const agentCtx = new Map()
  const sections = new Map()
  const gated = new Map()
  const warned = new Set()
  const offSections = new Map()
  const reviewSections = new Map()
  let ready = false
  let writing = Promise.resolve()

  const log = async (row) => {
    try {
      await mkdir(opts.dir, { recursive: true })
      await appendFile(join(opts.dir, 'log.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...row })}\n`)
    } catch {}
  }

  const ensure = async () => {
    if (ready) return
    ready = true
    try {
      const raw = await readFile(join(opts.dir, 'state.json'), 'utf8')
      const data = JSON.parse(raw)
      for (const id of data?.sessions ?? []) active.add(String(id))
      for (const id of data?.hard ?? []) hard.add(String(id))
      for (const id of data?.review ?? []) reviewing.add(String(id))
    } catch {}
  }

  const save = () => {
    writing = writing
      .then(async () => {
        await mkdir(opts.dir, { recursive: true })
        await writeFile(
          join(opts.dir, 'state.json'),
          JSON.stringify({ sessions: [...active], hard: [...hard], review: [...reviewing] }, null, 2),
        )
      })
      .catch(() => {})
    return writing
  }

  const attach = (id) => {
    if (sections.has(id)) return
    const scoped = agentCtx.get(id)
    if (!scoped) return
    const key = `${id}::protocol`
    const stale = registry.get(key)
    if (typeof stale === 'function') {
      try {
        stale()
      } catch {}
      registry.delete(key)
    }
    try {
      const dispose = scoped.systemPrompt.section({ name: 'tutor-protocol', order: 700, text: PROTOCOL })
      registry.set(key, dispose)
      sections.set(id, dispose)
    } catch (error) {
      void log({ kind: 'section-error', id, message: String(error?.message ?? error) })
    }
  }

  const detach = (id) => {
    const key = `${id}::protocol`
    const dispose = sections.get(id) ?? registry.get(key)
    sections.delete(id)
    registry.delete(key)
    if (typeof dispose !== 'function') return
    try {
      dispose()
    } catch {}
  }

  const armGate = (id, text = GATE_NOTICE) => {
    if (gated.has(id)) return
    const scoped = agentCtx.get(id)
    if (!scoped) return
    const key = `${id}::gate`
    const orphan = registry.get(key)
    if (typeof orphan === 'function') {
      try {
        orphan()
      } catch {}
      registry.delete(key)
    }
    try {
      const dispose = scoped.systemPrompt.context({ name: 'tutor-gate', order: 700, text })
      registry.set(key, dispose)
      gated.set(id, dispose)
    } catch (error) {
      void log({ kind: 'gate-error', id, message: String(error?.message ?? error) })
    }
  }

  const disarmGate = (id) => {
    const key = `${id}::gate`
    const dispose = gated.get(id) ?? registry.get(key)
    gated.delete(id)
    registry.delete(key)
    if (typeof dispose !== 'function') return
    try {
      dispose()
    } catch {}
  }

  const attachOff = (id) => {
    if (offSections.has(id)) return
    const scoped = agentCtx.get(id)
    if (!scoped) return
    const key = `${id}::off`
    const stale = registry.get(key)
    if (typeof stale === 'function') {
      try {
        stale()
      } catch {}
      registry.delete(key)
    }
    try {
      const dispose = scoped.systemPrompt.section({ name: 'tutor-off', order: 701, text: OFF_NOTICE })
      registry.set(key, dispose)
      offSections.set(id, dispose)
    } catch (error) {
      void log({ kind: 'section-error', id, message: String(error?.message ?? error) })
    }
  }

  const detachOff = (id) => {
    const key = `${id}::off`
    const dispose = offSections.get(id) ?? registry.get(key)
    offSections.delete(id)
    registry.delete(key)
    if (typeof dispose !== 'function') return
    try {
      dispose()
    } catch {}
  }

  const attachReview = (id) => {
    if (reviewSections.has(id)) return
    const scoped = agentCtx.get(id)
    if (!scoped) return
    const key = `${id}::review`
    const stale = registry.get(key)
    if (typeof stale === 'function') {
      try {
        stale()
      } catch {}
      registry.delete(key)
    }
    try {
      const dispose = scoped.systemPrompt.section({ name: 'tutor-review', order: 702, text: REVIEW_PROTOCOL })
      registry.set(key, dispose)
      reviewSections.set(id, dispose)
    } catch (error) {
      void log({ kind: 'section-error', id, message: String(error?.message ?? error) })
    }
  }

  const detachReview = (id) => {
    const key = `${id}::review`
    const dispose = reviewSections.get(id) ?? registry.get(key)
    reviewSections.delete(id)
    registry.delete(key)
    if (typeof dispose !== 'function') return
    try {
      dispose()
    } catch {}
  }

  const rehydrate = () => {
    try {
      const agents = ctx.get('agents')
      for (const agent of agents?.list?.() ?? []) {
        if (!agent?.ctx) continue
        agentCtx.set(agent.id, agent.ctx)
        if (active.has(agent.id)) {
          attach(agent.id)
          if (reviewing.has(agent.id)) attachReview(agent.id)
        }
      }
    } catch (error) {
      void log({ kind: 'rehydrate-error', message: String(error?.message ?? error) })
    }
  }

  const applyAction = async (id, action) => {
    await ensure()
    if (id === '') return { mode: 'unknown', gate: 'soft', note: '拿不到当前会话 id。' }
    warned.delete(id)
    if (action === 'on' || action === 'hard' || action === 'soft' || action === 'review') {
      active.add(id)
      detachOff(id)
      attach(id)
      if (action === 'hard') hard.add(id)
      if (action !== 'hard') hard.delete(id)
      if (action === 'review') {
        reviewing.add(id)
        attachReview(id)
      } else {
        reviewing.delete(id)
        detachReview(id)
      }
      await save()
      const gate = action === 'review' ? 'review' : hard.has(id) ? 'hard' : 'soft'
      void log({ kind: 'mode', id, mode: 'on', gate })
    } else if (action === 'off') {
      active.delete(id)
      hard.delete(id)
      reviewing.delete(id)
      detach(id)
      detachReview(id)
      attachOff(id)
      disarmGate(id)
      held.delete(id)
      await save()
      void log({ kind: 'mode', id, mode: 'off', gate: 'soft' })
    }
    const on = active.has(id)
    const strict = opts.hardGate || hard.has(id)
    const inReview = reviewing.has(id)
    return {
      mode: on ? 'on' : 'off',
      gate: inReview ? 'review' : strict ? 'hard' : 'soft',
      note: on
        ? inReview
          ? '评审阶段：直接把完整解答发过来（文字或图片），小错直接给改法，大问题只给一步提示。'
          : strict
            ? '硬闸门：第一次会先提醒你写尝试，同样没写尝试的消息再发一次就整步吞掉、不回复。'
            : '提问时先写一句「尝试：…」，否则只会收到一句让你补尝试的提示。'
        : '练习模式已关，并插入一条纠正提示覆盖之前的导师约定。若它仍然端着导师架子，开个新会话。',
    }
  }

  const tutorTool = {
    name: 'tutor_mode',
    description:
      '开关当前会话的练习模式并选择闸门强度。开启后助手按导师协议工作：不给完整解答，先要你的尝试，一次只给一级提示。soft 会回一句“先写你的尝试”；hard 第一次提醒，同样没写尝试的消息再发一次就整步吞掉、不回复；review 切到评审阶段，不拦消息，改成检查你发来的完整解答。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['on', 'off', 'status', 'hard', 'soft', 'review'],
          description:
            'on 开启（沿用当前强度），off 关闭，status 查看，hard 改用先提醒后静默，soft 改用只提醒，review 切到评审阶段（不拦消息，改成检查完整解答）。',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          mode: { type: 'string' },
          gate: { type: 'string' },
          session: { type: 'string' },
          note: { type: 'string' },
        },
        additionalProperties: false,
      },
      render: (args, value) => [{ type: 'text', text: `练习模式：${value.mode}（闸门：${value.gate}）\n${value.note}` }],
    },
    async execute(args, exec) {
      const id = String(exec?.agent?.id ?? '')
      return { ...(await applyAction(id, String(args?.action ?? 'status'))), session: id }
    },
  }

  const checkTool = {
    name: 'tutor_check',
    description:
      '校验学生某一步是否正确。只返回 verdict 与定位词，不返回解答、答案或下一步。题目与这一步都要给全。',
    parameters: {
      type: 'object',
      properties: {
        problem: { type: 'string', description: '题目原文，含已知条件。' },
        step: { type: 'string', description: '学生这一步的做法或结果，一句话即可。' },
      },
      required: ['problem', 'step'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: { verdict: { type: 'string' }, focus: { type: 'string' }, note: { type: 'string' } },
        additionalProperties: false,
      },
      render: (args, value) => [{ type: 'text', text: `${value.verdict}｜${value.focus}` }],
    },
    async execute(args, exec) {
      const llm = ctx.get('llm')
      const model = ctx.get('agentDefaultModel')
      if (!llm || !model) return { verdict: 'unavailable', focus: '缺少 llm 服务', note: '' }
      const selection = model.currentSelection()
      const problem = String(args?.problem ?? '')
      const step = String(args?.step ?? '')
      let raw = ''
      let reason = 'empty'
      for (let attempt = 0; attempt < 2; attempt += 1) {
        raw = ''
        reason = 'empty'
        try {
          const stream = llm.stream({
            provider: selection.provider,
            model: selection.model,
            system: VERIFIER,
            messages: [
              {
                role: 'user',
                content: [{ type: 'text', text: `题目：${problem}\n学生这一步：${step}` }],
              },
            ],
            maxTokens: 2048,
            temperature: 0,
            signal: exec?.signal,
          })
          for await (const chunk of stream) {
            if (chunk?.type === 'text-delta') raw += chunk.text
            if (chunk?.type === 'finish') {
              reason = chunk.reason?.kind ?? 'empty'
              break
            }
          }
        } catch (error) {
          return { verdict: 'error', focus: String(error?.message ?? error).slice(0, 60), note: '' }
        }
        if (raw.trim() !== '') break
        void log({ kind: 'check-empty', attempt, reason })
      }
      if (raw.trim() === '') {
        const focus =
          reason === 'max-tokens'
            ? '推理耗尽了输出预算'
            : reason === 'error'
              ? '供应商返回错误'
              : reason === 'aborted'
                ? '调用被取消'
                : '空输出'
        return { verdict: 'unknown', focus, note: '' }
      }
      const result = parseVerdict(raw)
      void log({ kind: 'check', verdict: result.verdict, chars: raw.length })
      const agentId = String(exec?.agent?.id ?? '')
      if (result.verdict === 'ok' && reviewing.has(agentId) && typeof exec.concludeTurn === 'function') {
        exec.concludeTurn()
        void log({ kind: 'conclude', id: agentId })
      }
      return result
    },
  }

  const disposers = [
    ctx.on('agent/created', ({ agent }) => {
      agentCtx.set(agent.id, agent.ctx)
      if (active.has(agent.id)) attach(agent.id)
    }),
    ctx.on('agent/disposed', ({ agent }) => {
      detach(agent.id)
      detachOff(agent.id)
      disarmGate(agent.id)
      agentCtx.delete(agent.id)
      held.delete(agent.id)
      warned.delete(agent.id)
    }),
    ctx.on('agent/pre-step', async (payload, next) => {
      const id = payload?.agent?.id
      if (!id) return next()
      const incoming = payload.messages ?? []
      if (incoming.length > 0) disarmGate(id)
      const pending = held.get(id)
      held.delete(id)
      if (!pending && incoming.length === 0) return next()
      const seen = new Set(incoming.map((message) => message?.id).filter(Boolean))
      const messages = pending ? [...pending.filter((message) => !seen.has(message?.id)), ...incoming] : incoming
      if (!active.has(id) || reviewing.has(id)) return pending ? { kind: 'enter', messages } : next()
      const text = readText(messages[messages.length - 1]).trim()
      if (hasMedia(messages[messages.length - 1])) return pending ? { kind: 'enter', messages } : next()
      const bare =
        text.length > 0 &&
        text.length < opts.bareThreshold &&
        QUESTION.test(text) &&
        !MARK.test(text) &&
        !CONTROL.test(text) &&
        !UTILITY.test(text) &&
        !HINT.test(text) &&
        !CLARIFY.test(text) &&
        !REVIEW.test(text) &&
        !ATTEMPT.test(text) &&
        !SUBSTANCE.test(text)
      if (!bare) {
        warned.delete(id)
        return pending ? { kind: 'enter', messages } : next()
      }
      const strict = opts.hardGate || hard.has(id)
      if (strict && warned.has(id)) {
        held.set(id, messages)
        void log({ kind: 'gate', id, mode: 'reject', chars: text.length, head: text.slice(0, 60) })
        return { kind: 'reject' }
      }
      if (strict) warned.add(id)
      armGate(id, strict ? HARD_WARN : GATE_NOTICE)
      void log({ kind: 'gate', id, mode: strict ? 'warn' : 'notice', chars: text.length, head: text.slice(0, 60) })
      return pending ? { kind: 'enter', messages } : next()
    }),
    ctx.tools.register(tutorTool),
    ctx.tools.register(checkTool),
    (() => {
      try {
        return ctx.commands.register({
          name: 'tutor',
          description: '开关练习模式并选择闸门强度（on / off / status / hard / soft）',
          input: { hint: 'on | off | status | hard | soft' },
          async handler({ agent, rawInput }) {
            const raw = String(rawInput ?? '').trim().toLowerCase()
            const allowed = ['on', 'off', 'status', 'hard', 'soft', 'review']
            if (raw !== '' && !allowed.includes(raw)) {
              return { kind: 'error', text: `未知参数「${raw}」。用法：/tutor on|off|status|hard|soft|review` }
            }
            const result = await applyAction(String(agent?.id ?? ''), raw === '' ? 'status' : raw)
            return { kind: 'success', text: `练习模式：${result.mode}（闸门：${result.gate}）\n${result.note}` }
          },
        })
      } catch (error) {
        void log({ kind: 'command-error', message: String(error?.message ?? error) })
        return () => {}
      }
    })(),
  ]

  void ensure().then(rehydrate)
  void log({ kind: 'boot', hardGate: opts.hardGate, bareThreshold: opts.bareThreshold, hasCommands: Boolean(ctx.commands) })

  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {}
    }
    for (const id of [...sections.keys()]) detach(id)
    for (const id of [...offSections.keys()]) detachOff(id)
    for (const id of [...gated.keys()]) disarmGate(id)
  }
}
