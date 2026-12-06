# summaries — a Claude Code mod

Adds a `summary` tool that Claude can call at the end of an update. It shows a
collapsible **Summary ›** row in the chat. Open it to see each point with a
**Read** button, so you can tick off what you've already gone through. The
counter shows how many points you've read.

- **All Read** marks every point at once.
- **Keep Here** (in the Summaries panel) pins a summary in place; new points start a new summary below.
- A **Summaries panel** beside the chat lists your summaries and doesn't move
- **Open in Side Panel** on a summary row opens that summary, already expanded, in the panel and leaves the chat row as it is
  when the chat scrolls. Open it with `/summaries` or the **Open** button.
- A bar above the message box shows how many points are still unread.

## Install

In any Claude Code chat, type:

```
/plugin marketplace add epicoia/claude-summaries
/plugin install summaries@claude-summaries
```

Then ask Claude: "use the summary tool for your update summaries".
