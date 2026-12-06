import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ResolveInput } from 'claude-code'

import type { SummaryEntry, SummaryView } from '../types'

// Claude calls this tool with the update summary; the chat draws the call as a
// collapsed "Summary ›" row, and each point carries a Read button.
const TOOL = 'summary'
const views = atom({ plugin: 'summaries', key: 'views' } as const, {}, { shape: 'views-1' })
// Every summary call in order, so the newest one can carry the unread points of the older ones
const entries = atom({ plugin: 'summaries', key: 'entries' } as const, [] as SummaryEntry[], { shape: 'entries-1' })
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
    if (id) await update($, entries, list => list.some(x => x.id === id) ? list : [...list, { id, heading: typeof heading === 'string' ? heading : undefined, points }])
    return { result: `Summary with ${n} points shown to the user.` }
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!/(^|__)summary$/.test(e.props.tool)) return next(e)
    return drawRow($, e, e.props.tool_use_id, e.props.input as Input | undefined)
  })

  // Side panel: every summary that gathers points (the newest and the kept ones), newest first
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const all = await read($, views)
    const list = await read($, entries)
    const shown = list.filter((x, k) => k === list.length - 1 || all[x.id]?.pinned || all[x.id]?.sent).reverse()
    return (
      <Box flexDirection="column" gap={1}>
        {shown.length === 0 && <Text dimColor>No summaries yet.</Text>}
        {await Promise.all(shown.map(x => drawRow($, e, x.id, undefined, true)))}
      </Box>
    )
  })

  // Bar above the message box: how many points are unread, and a button that opens the panel
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const all = await read($, views)
    const list = await read($, entries)
    const unread = list.reduce((n, x) => n + x.points.filter((_, i) => !(all[x.id] ?? EMPTY).read.includes(i)).length, 0)
    if (unread === 0) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" gap={2}>
        <Text>Summary <Text dimColor>· {unread} unread</Text></Text>
        <Button key="open-summaries" variant="secondary" onPress={() => $.ui.open({ id: PANE, title: 'Summaries' })}>
          Open
        </Button>
      </Box>
    )
  })
}

// One summary row, drawn in the chat (on the tool call) or in the side panel
async function drawRow($: EngineInterface, e: ResolveInput, id: string, input: Input | undefined, inPane = false) {
    const { Box, Text, Button, Markdown } = $.ui.resolve(e)
    const all = await read($, views)
    let list = await read($, entries)
    // A call from before this version: add it so it still draws
    if (!list.some(x => x.id === id)) list = [...list, { id, heading: input?.heading, points: pointsOf(input) }]
    const viewOf = (k: string) => all[k] ?? EMPTY
    const idx = list.findIndex(x => x.id === id)
    // A row gathers older unread points when it is the newest, or was kept with Keep Here.
    // It takes them from the rows since the previous kept row.
    const isPinned = viewOf(id).pinned === true
    const isLatest = idx === list.length - 1 || isPinned
    let from = 0
    for (let k = idx - 1; k >= 0; k--) if (viewOf(list[k]!.id).pinned) { from = k + 1; break }
    const setView = (k: string, fn: (v: SummaryView) => SummaryView) =>
      update($, views, map => ({ ...map, [k]: fn(map[k] ?? EMPTY) }))

    // Carried points read from this row stay listed here, dimmed
    const keep = (keys: string[]) =>
      setView(id, v => ({ ...v, kept: [...new Set([...(v.kept ?? []), ...keys])] }))

    // The points this row shows: its own, plus on the newest row every unread point of older summaries
    type Item = { owner: string; i: number; p: { title: string; detail?: string }; carried: boolean }
    const own: Item[] = (list.find(x => x.id === id)?.points ?? []).map((p, i) => ({ owner: id, i, p, carried: false }))
    const carried: Item[] = isLatest
      ? list.slice(from, idx).flatMap(x => x.points.map((p, i) => ({ owner: x.id, i, p, carried: true })))
          .filter(it => !viewOf(it.owner).read.includes(it.i) || (viewOf(id).kept ?? []).includes(`${it.owner}:${it.i}`))
      : []
    // Older rows give their unread points to the newest one and show only what was read here
    const items = isLatest ? [...carried, ...own] : own
    const unreadOwn = own.filter(it => !viewOf(id).read.includes(it.i)).length
    const view = viewOf(id)
    const readCount = items.filter(it => viewOf(it.owner).read.includes(it.i)).length
    const done = items.length > 0 && readCount >= items.length

    if (!inPane && !isLatest && unreadOwn > 0) {
      return (
        <Box flexDirection="column">
          <Text dimColor>Summary · {unreadOwn} unread moved to the latest summary below</Text>
        </Box>
      )
    }

    const heading = list.find(x => x.id === id)?.heading
    // The chat and the side panel open and close a row apart; in the panel a row starts open
    const isOpen = inPane ? view.paneClosed !== true : view.isOpen
    const toggle = () => setView(id, v => inPane ? { ...v, paneClosed: v.paneClosed !== true } : { ...v, isOpen: !v.isOpen })
    return (
      <Box flexDirection="column">
        <Box key={`${id}:head`} flexDirection="row" justifyContent="space-between" gap={2}>
          <Box flexDirection="column" gap={1}>
            <Button key={`${id}:toggle`} onPress={toggle}>
              Summary {isOpen ? '⌄' : '›'}{' '}
              <Text dimColor>{done ? '✓ all read' : `${readCount}/${items.length} read`}</Text>
            </Button>
            {!inPane && (
              <Button
                key={`${id}:pane`}
                variant="secondary"
                onPress={async () => {
                  // Leave the chat row as it is; show this summary open in the side panel
                  await setView(id, v => ({ ...v, sent: true, paneClosed: false }))
                  await $.ui.open({ id: PANE, title: 'Summaries' })
                }}
              >
                Open in Side Panel
              </Button>
            )}
          </Box>
          <Box flexDirection="column" alignItems="flex-end" flexShrink={1}>
            <Button
              key={`${id}:keep`}
              variant={isPinned ? undefined : 'secondary'}
              dimColor={isPinned}
              onPress={() => setView(id, v => ({ ...v, pinned: !v.pinned }))}
            >
              {isPinned ? '✓ Kept here' : 'Keep Here'}
            </Button>
            <Text dimColor>{isPinned ? 'Stays here; new points start a new summary below. Press to undo.' : 'Keep this summary here; new points go into a new one below.'}</Text>
          </Box>
        </Box>
        {isOpen && (
          <Box flexDirection="column" gap={1} paddingLeft={2} paddingTop={1}>
            {carried.length > 0 && <Text dimColor>Still unread from earlier:</Text>}
            {items.map((it, n) => {
              const isRead = viewOf(it.owner).read.includes(it.i)
              const showHeading = !it.carried && it.i === 0 && typeof heading === 'string' && heading !== ''
              return (
                <Box key={`${id}:${it.owner}:${it.i}`} flexDirection="column">
                  {showHeading && <Markdown text={heading as string} />}
                  <Box flexDirection="row" justifyContent="space-between" gap={2}>
                    <Box flexGrow={1} flexShrink={1}>
                      <Markdown text={`**${n + 1}. ${it.p.title}**`} dimColor={isRead} />
                    </Box>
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
                </Box>
              )
            })}
            {!done && (
              <Box key={`${id}:readall`} flexDirection="row" justifyContent="flex-end">
                <Button
                  key={`${id}:readall:btn`}
                  variant="secondary"
                  onPress={async () => {
                    await keep(items.filter(it => it.carried).map(it => `${it.owner}:${it.i}`))
                    await update($, views, map => {
                      const out = { ...map }
                      for (const it of items) {
                        const v = out[it.owner] ?? EMPTY
                        if (!v.read.includes(it.i)) out[it.owner] = { ...v, read: [...v.read, it.i] }
                      }
                      return out
                    })
                  }}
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
