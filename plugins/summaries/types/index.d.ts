export type SummaryView = { isOpen: boolean; read: number[] }

declare module 'claude-code' {
  interface PluginState {
    summaries: { views: Shaped<Record<string, SummaryView>> }
  }
}
