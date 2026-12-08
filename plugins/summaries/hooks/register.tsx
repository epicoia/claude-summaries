import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ResolveInput } from 'claude-code'

import type { SummaryEntry, SummaryView } from '../types'

// Claude calls this tool with the update summary; the chat draws the call as a
// collapsed "Summary ›" row, and each point carries a Read button.
const TOOL = 'summary'
const views = atom({ plugin: 'summaries', key: 'views' } as const, {}, { shape: 'views-1' })
// Every summary call in order, so the newest one can carry the unread points of the older ones
const entries = atom({ plugin: 'summaries', key: 'entries' } as const, [] as SummaryEntry[], { shape: 'entries-1' })
// Whether the bar above the message box shows the newest summary open
const barOpen = atom({ plugin: 'summaries', key: 'barOpen' } as const, false, { shape: 'bar-1' })
// Order of the points: oldest first by default, newest first when switched
const newestFirst = atom({ plugin: 'summaries', key: 'newestFirst' } as const, false, { shape: 'order-1' })
// Read points: dimmed in place (default) or gone from the list
const hideRead = atom({ plugin: 'summaries', key: 'hideRead' } as const, false, { shape: 'hide-1' })
// The reply that sent each summary, by its call's id, read from the chat once Show asks for it
const replies = atom({ plugin: 'summaries', key: 'replies' } as const, {}, { shape: 'replies-1' })
// Which points show their reply (`owner:i`)
const shownReplies = atom({ plugin: 'summaries', key: 'shownReplies' } as const, [] as string[], { shape: 'shown-1' })
const PANE = 'summaries'
const EMPTY: SummaryView = { isOpen: false, read: [] }

type Point = { title: string; detail?: string }
type Input = { heading?: string; points?: Point[] }

const pointsOf = (input: unknown): Point[] => {
  let list: unknown = (input as Input | undefined)?.points
  // Some callers send the array as a JSON string
  if (typeof list === 'string') {
    try { list = JSON.parse(list) } catch { list = [] }
  }
  return Array.isArray(list)
    ? list.filter(p => p && typeof p.title === 'string').map(p => ({ title: p.title, detail: typeof p.detail === 'string' ? p.detail : undefined }))
    : []
}

// When a summary was sent: "14:32" today, "Dec 7, 14:32" on another day
const pad = (n: number) => String(n).padStart(2, '0')
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const timeOf = (at: number | undefined) => {
  if (typeof at !== 'number') return ''
  const d = new Date(at)
  const now = new Date()
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toDateString() === now.toDateString() ? time : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${time}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: TOOL,
      title: 'Summary',
      isDeferred: false,
      isReadOnly: true,
      description:
        'Shows the user the summary of an update as a collapsed "Summary" row in the chat, which they click to open. ' +
        'Pass each change as one point: a short bold-style title and its detail in markdown (bullets, links). ' +
        'Each point gets its own Read button for the user. Call it once at the end of EVERY reply that reports finished work (the newest summary also carries the unread points of earlier ones), ' +
        'and keep the reply text itself to one or two lines plus any link.',
      whenToUse: 'At the end of each reply that reports what changed, instead of a long summary in the reply text.',
      inputSchema: {
        type: 'object',
        properties: {
          heading: { type: 'string', description: 'Optional one-line heading shown inside the summary, e.g. the preview link.' },
          points: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'The point in a few words, e.g. "Total paid bars use the combined total".' },
                detail: { type: 'string', description: 'Markdown with the detail of this point.' },
              },
              required: ['title'],
            },
          },
        },
        required: ['points'],
      },
    })
    await $.command.register({ name: 'summaries', description: 'Open the Summaries panel beside the chat' })
    return next(e)
  })

  on('command.run', { command: 'summaries' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Summaries' })
    return { text: 'Summaries panel opened.' }
  })

  on('tool.run', { tool: `mcp__summaries__${TOOL}` }, async ($, e) => {
    // tool.run spreads the tool's arguments beside `tool` on the event itself
    const points = pointsOf(e)
    const n = points.length
    const id = (e as { tool_use_id?: string }).tool_use_id ?? ''
    const heading = (e as Input).heading
    if (id) await update($, entries, list => list.some(x => x.id === id) ? list : [...list, { id, heading: typeof heading === 'string' ? heading : undefined, at: Date.now(), points }])
    return { result: `Summary with ${n} points shown to the user.` }
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!/(^|__)summary$/.test(e.props.tool)) return next(e)
    // Nothing in the chat: the bar above the message box opens the summaries in the side panel
    if (e.props.isExpanded) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  // Side panel: every summary that gathers points (the newest and the kept ones), newest first
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const all = await read($, views)
    const list = await read($, entries)
    const shown = list.filter((x, k) => k === list.length - 1 || all[x.id]?.sent).reverse()
    return (
      <Box flexDirection="column" gap={1}>
        {shown.length === 0 && <Text dimColor>No summaries yet.</Text>}
        {await Promise.all(shown.map(x => drawRow($, e, x.id, undefined, 'pane')))}
      </Box>
    )
  })

  // Bar above the message box: how many points are unread, Open (shows the newest summary
  // right here) and Open in Side Panel. Nothing is drawn in the chat itself.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const all = await read($, views)
    const list = await read($, entries)
    const isOpen = await read($, barOpen)
    const unread = list.reduce((n, x) => n + x.points.filter((_, i) => !(all[x.id] ?? EMPTY).read.includes(i)).length, 0)
    if (list.length === 0 || (unread === 0 && !isOpen)) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const latest = list[list.length - 1]!
    return (
      <Box flexDirection="column" gap={1}>
        <Box key="summaries:bar" flexDirection="row" gap={2}>
          <Box flexGrow={1}>
            <Text>Summary <Text dimColor>· {unread === 0 ? '✓ all read' : `${unread} unread`}</Text></Text>
          </Box>
          <Button key="summaries:open" variant="secondary" onPress={() => update($, barOpen, v => !v)}>
            {isOpen ? 'Close' : 'Open'}
          </Button>
          <Button
            key="summaries:pane"
            variant="secondary"
            onPress={async () => {
              await update($, barOpen, () => false)
              await $.ui.open({ id: PANE, title: 'Summaries' })
            }}
          >
            Open in Side Panel
          </Button>
        </Box>
        {isOpen && (await drawRow($, e, latest.id, undefined, 'bar'))}
      </Box>
    )
  })
}

// The text of the reply that made a summary call: the assistant's words from the prompt
// before the call to the next prompt (the closing line after the call included)
async function replyOf($: EngineInterface, toolUseId: string): Promise<string> {
  const msgs = await $.session.messages()
  const at = msgs.findIndex(m => m.role === 'assistant' && m.toolUses.some(t => t.tool_use_id === toolUseId))
  if (at < 0) return ''
  const isPrompt = (m: (typeof msgs)[number]) => m.role === 'user' && m.text.trim() !== '' && !(m.toolResults?.length)
  let start = at
  while (start > 0 && !isPrompt(msgs[start - 1]!)) start--
  let end = at
  while (end < msgs.length - 1 && !isPrompt(msgs[end + 1]!)) end++
  return msgs.slice(start, end + 1).filter(m => m.role === 'assistant' && m.text.trim() !== '').map(m => m.text.trim()).join('\n\n')
}

// Show: shows (or hides) under a point the reply that sent it
async function toggleReply($: EngineInterface, owner: string, key: string) {
  const shown = await read($, shownReplies)
  if (shown.includes(key)) return update($, shownReplies, list => list.filter(k => k !== key))
  const known = await read($, replies)
  if (!known[owner]) {
    const text = await replyOf($, owner)
    await update($, replies, map => ({ ...map, [owner]: text }))
  }
  await update($, shownReplies, list => [...list, key])
}

// One summary, drawn in the side panel (with its own Summary toggle) or open under the bar
async function drawRow($: EngineInterface, e: ResolveInput, id: string, input: Input | undefined, mode: 'pane' | 'bar') {
    const { Box, Text, Button, Markdown } = $.ui.resolve(e)
    const all = await read($, views)
    let list = await read($, entries)
    // A call from before this version: add it so it still draws
    if (!list.some(x => x.id === id)) list = [...list, { id, heading: input?.heading, points: pointsOf(input) }]
    const viewOf = (k: string) => all[k] ?? EMPTY
    const idx = list.findIndex(x => x.id === id)
    // The newest row gathers the unread points of every older row
    const isLatest = idx === list.length - 1
    const from = 0
    const setView = (k: string, fn: (v: SummaryView) => SummaryView) =>
      update($, views, map => ({ ...map, [k]: fn(map[k] ?? EMPTY) }))

    // Carried points read from this row stay listed here, dimmed
    const keep = (keys: string[]) =>
      setView(id, v => ({ ...v, kept: [...new Set([...(v.kept ?? []), ...keys])] }))

    // The points this row shows: its own, plus on the newest row every unread point of older summaries
    type Item = { owner: string; i: number; p: { title: string; detail?: string }; carried: boolean; at?: number }
    const own: Item[] = (list.find(x => x.id === id)?.points ?? []).map((p, i) => ({ owner: id, i, p, carried: false, at: list.find(x => x.id === id)?.at }))
    const carried: Item[] = isLatest
      ? list.slice(from, idx).flatMap(x => x.points.map((p, i) => ({ owner: x.id, i, p, carried: true, at: x.at })))
          .filter(it => !viewOf(it.owner).read.includes(it.i) || (viewOf(id).kept ?? []).includes(`${it.owner}:${it.i}`))
      : []
    // Older rows give their unread points to the newest one and show only what was read here
    const items = isLatest ? [...carried, ...own] : own
    const view = viewOf(id)
    const readCount = items.filter(it => viewOf(it.owner).read.includes(it.i)).length
    const done = items.length > 0 && readCount >= items.length

    const heading = list.find(x => x.id === id)?.heading
    // In the panel a summary starts open; under the bar it shows only when the bar is open
    const isOpen = mode === 'bar' || view.paneClosed !== true
    const toggle = () => setView(id, v => ({ ...v, paneClosed: v.paneClosed !== true }))
    const isNewestFirst = await read($, newestFirst)
    // Numbers follow age (1 is the oldest) whichever way the list is shown
    const isHidingRead = await read($, hideRead)
    const shown = await read($, shownReplies)
    const knownReplies = await read($, replies)
    // Marks every point of this summary read (from the head or under the last point)
    const readAll = async () => {
      await keep(items.filter(it => it.carried).map(it => `${it.owner}:${it.i}`))
      await update($, views, map => {
        const out = { ...map }
        for (const it of items) {
          const v = out[it.owner] ?? EMPTY
          if (!v.read.includes(it.i)) out[it.owner] = { ...v, read: [...v.read, it.i] }
        }
        return out
      })
    }
    const ordered = items.map((it, n) => ({ it, num: n + 1 }))
      .filter(({ it }) => !(isHidingRead && viewOf(it.owner).read.includes(it.i)))
    if (isNewestFirst) ordered.reverse()
    return (
      <Box flexDirection="column">
        {mode === 'pane' && (
          <Box key={`${id}:head`} flexDirection="row" gap={1}>
            <Button key={`${id}:toggle`} onPress={toggle}>
              Summary {isOpen ? '⌄' : '›'}{' '}
              <Text dimColor>{done ? '✓ all read' : `${readCount}/${items.length} read`}</Text>
            </Button>
            <Button key={`${id}:order`} variant="secondary" onPress={() => update($, newestFirst, v => !v)}>
              {isNewestFirst ? 'Newest first ↓' : 'Oldest first ↓'}
            </Button>
            <Button key={`${id}:hide`} variant="secondary" onPress={() => update($, hideRead, v => !v)}>
              {isHidingRead ? 'Read = Gone' : 'Read = Dim'}
            </Button>
            {!done && (
              <Button key={`${id}:readall:head`} variant="secondary" onPress={readAll}>
                <Text color="#d4fa69" bold>All Read</Text>
              </Button>
            )}
          </Box>
        )}
        {isOpen && (
          <Box flexDirection="column" gap={1} paddingLeft={2} paddingTop={mode === 'pane' ? 1 : 0}>
            {ordered.map(({ it, num }, k) => {
              const isFirstCarried = it.carried && (k === 0 || !ordered[k - 1]!.it.carried)
              const isRead = viewOf(it.owner).read.includes(it.i)
              const isReplyShown = shown.includes(`${it.owner}:${it.i}`)
              const replyText = knownReplies[it.owner] ?? ''
              const showHeading = !it.carried && it.i === 0 && typeof heading === 'string' && heading !== ''
              return (
                <Box key={`${id}:${it.owner}:${it.i}`} flexDirection="column">
                  {isFirstCarried && <Text dimColor>Still unread from earlier:</Text>}
                  {showHeading && <Markdown text={heading as string} />}
                  <Box flexDirection="row" justifyContent="space-between" gap={1}>
                    <Box flexGrow={1} flexShrink={1}>
                      <Markdown text={`**${num}. ${it.p.title}**${it.at ? ` · ${timeOf(it.at)}` : ''}`} dimColor={isRead} />
                    </Box>
                    <Button
                      key={`${id}:go:${it.owner}:${it.i}`}
                      variant="secondary"
                      dimColor={isRead}
                      // Shows the reply that sent this point right here (the app doesn't let mods scroll the chat)
                      onPress={() => toggleReply($, it.owner, `${it.owner}:${it.i}`)}
                    >
                      {isReplyShown ? 'Hide' : 'Show'}
                    </Button>
                    <Button
                      key={`${id}:read:${it.owner}:${it.i}`}
                      variant={isRead ? undefined : 'primary'}
                      dimColor={isRead}
                      onPress={async () => {
                        if (it.carried && !isRead) await keep([`${it.owner}:${it.i}`])
                        await setView(it.owner, v => ({ ...v, read: isRead ? v.read.filter(x => x !== it.i) : [...v.read, it.i] }))
                      }}
                    >
                      {isRead ? '✓ Read' : 'Read'}
                    </Button>
                  </Box>
                  {it.p.detail && <Markdown text={it.p.detail} dimColor={isRead} />}
                  {isReplyShown && (
                    <Box key={`${id}:reply:${it.owner}:${it.i}`} flexDirection="column" borderStyle="round" borderDimColor paddingX={1} marginTop={1}>
                      <Text dimColor>The reply this came from:</Text>
                      <Markdown text={replyText || '_That reply is no longer in this chat (it was cleared or compacted)._'} />
                    </Box>
                  )}
                </Box>
              )
            })}
            {!done && (
              <Box key={`${id}:readall`} flexDirection="row" justifyContent="flex-end">
                <Button
                  key={`${id}:readall:btn`}
                  variant="secondary"
                  onPress={readAll}
                >
                  <Text color="#d4fa69" bold>All Read</Text>
                </Button>
              </Box>
            )}
          </Box>
        )}
      </Box>
    )
}
