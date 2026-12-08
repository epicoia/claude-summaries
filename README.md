# summaries — a Claude Code mod

Adds a `summary` tool that Claude can call at the end of an update. Nothing is
added to the chat itself: a bar above the message box shows how many points are
still unread, with two buttons.

- **Open** shows the summary right there, each point with a **Read** button.
  **All Read** marks every point at once.
- **Open in Side Panel** shows it in a Summaries panel beside the chat, which
  doesn't move when the chat scrolls. `/summaries` opens the panel too.
- In the panel, a button next to **Summary** switches between **Oldest first**
  (the default) and **Newest first**. Next to it, **Read = Dim** keeps read
  points dimmed in place; press it for **Read = Gone** to drop them from the list.
  A green **All Read** sits next to them too.
- Each point's title shows when it was sent (`14:32`, or `Dec 7, 14:32` on
  an earlier day).
- **Show** beside each point shows the reply that sent it, right under the point
  (the desktop app doesn't let mods scroll the chat). **Hide** folds it away.
- The newest summary also carries every unread point of older ones.

## Install

In any Claude Code chat, type:

```
/plugin marketplace add epicoia/claude-summaries
/plugin install summaries@claude-summaries
```

Then ask Claude: "use the summary tool for your update summaries".
