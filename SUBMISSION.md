# Plugin directory submission — summaries

**Name:** summaries
**Repository:** https://github.com/epicoia/claude-summaries (plugin folder: `plugins/summaries`)
**License:** MIT
**Icon:** `plugins/summaries/.claude-plugin/icon.png` (1024×1024)

**Short description:**
Update summaries in a clickable Summary row, with a Read button on each point.

**Long description:**
Adds a `summary` tool Claude calls at the end of a reply that reports finished
work. The chat shows it as a collapsed "Summary ›" row with a read counter.
Open it to see each point with its own Read button, plus an "All Read" button
under the last point. Points you haven't read carry forward into the newest
summary, so nothing gets lost while you keep asking for more work.

**What it does / doesn't do:**
- Draws only on its own tool's row; no network access, no file access, no
  commands run.
- Stores only which points were read, in the session's state.
