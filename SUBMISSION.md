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
its own Read button and the time it was sent, plus an "All Read" button. Show
opens the reply a point came from right under it. In the panel you can sort
oldest or newest first, and choose whether read points stay dimmed or disappear.
Points you haven't read carry forward into the newest summary, so nothing gets
lost while you keep asking for more work.

**What it does / doesn't do:**
- Draws the bar above the message box and the Summaries panel; hides its own
  tool's row in the chat. Reads this chat's own messages only when you press
  Show. No network access, no file access, no commands run.
- Stores only the summaries, which points were read, the replies you opened
  with Show and your panel settings, in the session's state.
