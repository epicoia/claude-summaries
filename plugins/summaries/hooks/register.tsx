import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { SummaryView } from '../types'

// Claude calls this tool with the update summary; the chat draws the call as a
// collapsed "Summary ›" row, and each point carries a Read button.
const TOOL = 'summary'
const views = atom({ plugin: 'summaries', key: 'views' } as const, {}, { shape: 'views-1' })

type Point = { title: string; detail?: string }
type Input = { heading?: string; points?: Point[] }

const pointsOf = (input: unknown): Point[] => {
  const list = (input as Input | undefined)?.points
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
        'Each point gets its own Read button for the user. Call it once at the end of a reply that reports finished work, ' +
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
    return next(e)
  })

  on('tool.run', { tool: `mcp__summaries__${TOOL}` }, async ($, e) => {
    const n = pointsOf(e.input).length
    return { result: `Summary with ${n} points shown to the user.` }
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!/(^|__)summary$/.test(e.props.tool)) return next(e)
    const { Box, Text, Button, Markdown } = $.ui.resolve(e)
    const id = e.props.tool_use_id
    const input = e.props.input as Input | undefined
    const points = pointsOf(input)
    const all = await read($, views)
    const view: SummaryView = all[id] ?? { isOpen: false, read: [] }
    const set = (fn: (v: SummaryView) => SummaryView) =>
      update($, views, map => ({ ...map, [id]: fn(map[id] ?? { isOpen: false, read: [] }) }))
    const readCount = view.read.length
    const done = points.length > 0 && readCount >= points.length

    return (
      <Box flexDirection="column">
        <Button key={`${id}:toggle`} onPress={() => set(v => ({ ...v, isOpen: !v.isOpen }))}>
          Summary {view.isOpen ? '⌄' : '›'}{' '}
          <Text dimColor>{done ? '✓ all read' : `${readCount}/${points.length} read`}</Text>
        </Button>
        {view.isOpen && (
          <Box flexDirection="column" gap={1} paddingLeft={2} paddingTop={1}>
            {typeof input?.heading === 'string' && input.heading !== '' && <Markdown text={input.heading} />}
            {points.map((p, i) => {
              const isRead = view.read.includes(i)
              return (
                <Box key={`${id}:${i}`} flexDirection="column">
                  <Box flexDirection="row" justifyContent="space-between" gap={2}>
                    <Box flexGrow={1} flexShrink={1}>
                      <Markdown text={`**${i + 1}. ${p.title}**`} dimColor={isRead} />
                    </Box>
                    <Button
                      key={`${id}:read:${i}`}
                      variant={isRead ? undefined : 'primary'}
                      onPress={() => set(v => ({ ...v, read: isRead ? v.read.filter(x => x !== i) : [...v.read, i] }))}
                    >
                      {isRead ? '✓ Read' : 'Read'}
                    </Button>
                  </Box>
                  {p.detail && <Markdown text={p.detail} dimColor={isRead} />}
                </Box>
              )
            })}
          </Box>
        )}
      </Box>
    )
  })
}
