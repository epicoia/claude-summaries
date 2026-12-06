# Plugin directory submission — summaries

**Name:** summaries
**Repository:** https://github.com/epicoia/claude-summaries (plugin folder: `plugins/summaries`)
**License:** MIT
**Icon:** `plugins/summaries/.claude-plugin/icon.png` (1024×1024)

**Short description:**
Update summaries in a bar above the message box, with a Read button on each point.

**Long description:**
Adds a `summary` tool Claude calls at the end of a reply that reports finished
work. Nothing is added to the chat: a bar above the message box shows how many
points are unread, with two buttons. Open shows the newest summary right there;
Open in Side Panel shows it in a Summaries panel beside the chat. Each point has
its own Read button, plus an "All Read" button. Points you haven't read carry
forward into the newest summary, so nothing gets lost while you keep asking for
more work.

**What it does / doesn't do:**
- Draws the bar above the message box and the Summaries panel; hides its own
  tool's row in the chat. No network access, no file access, no commands run.
- Stores only the summaries and which points were read, in the session's state.
