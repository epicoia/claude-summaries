export type SummaryView = { isOpen: boolean; read: number[]; kept?: string[]; pinned?: boolean; sent?: boolean; paneClosed?: boolean }
export type SummaryEntry = { id: string; heading?: string; points: { title: string; detail?: string }[] }

declare module 'claude-code' {
  interface PluginState {
    summaries: {
      views: Shaped<Record<string, SummaryView>>
      entries: Shaped<SummaryEntry[]>
      barOpen: Shaped<boolean>
      newestFirst: Shaped<boolean>
      hideRead: Shaped<boolean>
    }
  }
}
