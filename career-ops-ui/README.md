# Career Ops UI

A local web app for [career-ops](https://github.com/santifer/career-ops): everything it can do, from the browser. No terminal, no text editor.

It runs on your own computer, talks only to `localhost`, and drives the career-ops checkout it sits in without changing any of career-ops' code.

## Start it

Double-click **`Career Ops UI.cmd`** in this folder, or run:

```bash
cd career-ops-ui
npm install     # first time only
npm run app     # builds if needed, starts the app, opens your browser
```

The app opens at <http://127.0.0.1:4310>. Close the terminal window to stop it.

Requirements: Node.js 24 or newer, the career-ops checkout around this folder (you can point it elsewhere in Settings → System & updates), and for the AI workflows the [Claude Code](https://claude.com/claude-code) command-line tool, signed in.

To try it without touching your real files, run `npm run app:sandbox`. It uses sample data in `.sandbox/`.

## Getting career-ops updates

All of this app is in `career-ops-ui/`, a folder upstream does not have, so pulling upstream changes cannot conflict with it.

```bash
git remote add upstream https://github.com/santifer/career-ops.git   # once
git pull upstream main                                              # whenever you want updates
```

On GitHub, **Sync fork → Update branch** does the same. **Never choose "Discard commits"**: that deletes this folder from your fork.

On a new clone, tell career-ops' updater the folder is yours:

```bash
echo career-ops-ui/ >> config/local-paths.txt
```

## What is where

| Page | What you do there |
|---|---|
| **Today** | Paste a job posting to evaluate it; see what needs attention |
| **Inbox** | Postings waiting for a decision: evaluate, skip, add more |
| **Scanner** | Scan company job boards, see what was found and why things were filtered, schedule scans |
| **Applications** | Your tracker as a table or a board; change statuses, add notes, open any application |
| **Reports** | Every evaluation report; compare roles side by side |
| **CV & documents** | Edit your CV, see generated CVs and cover letters, run the pre-send checks, manage templates |
| **Interviews** | Prep notes, practice, debriefs, your story bank, assessments |
| **Outreach** | Contacts, follow-ups, employer replies, outreach and offer workflows |
| **Insights** | Funnel, patterns, pay, skill gaps, timing |
| **Assistant** | Run any career-ops AI workflow from a form, or ask in your own words |
| **Tools** | Every career-ops script with a form for its options |
| **Activity** | Everything that ran, with its log |
| **Settings** | Every configuration file: profile, targeting, scanner, plugins, secrets, updates |
| **Files** | Browse and edit every file you own |

Press **Ctrl+K** anywhere to search pages, workflows, tools and files.

## How it treats your data

- **Your files stay yours.** The app writes only your own career-ops files (CV, profile, tracker, reports and so on), and only when you click something. It never edits career-ops' scripts or prompts. The one exception is the update button in Settings, which runs career-ops' own updater after you confirm.
- **Every save is recoverable.** Before a file is overwritten, the previous version is copied to this app's `.state/backups` folder. Open **History** in any editor to restore one.
- **No silent overwrites.** If a file changed on disk after you opened it (a scan wrote to it, for example), the save is refused and you choose which version to keep.
- **Tracker changes go through career-ops' own scripts**, so its locking and validation always apply.
- **Nothing is ever sent for you.** The app drafts applications, emails and messages. You send them.
- **Secrets are write-only.** API keys you save in Settings are never shown again and no AI run can read them.
- **Local only.** The server listens on `127.0.0.1` and refuses requests from other sites.

## How AI runs are limited

AI workflows run through your Claude Code CLI with your existing login. Each run has one of three permission levels, shown before you start it:

| Level | May do |
|---|---|
| Read only | Read your career-ops files |
| Research | Also search and fetch web pages |
| Full workflow | Also write your own career-ops files and run career-ops scripts |

Whatever the level, a guard checks every file write and command before it happens: writes outside your own files are blocked, and the only commands allowed are career-ops scripts. There is no "skip all permissions" mode.

AI runs use your Claude plan or API credit. The cost of each conversation is shown on it.

## For development

```bash
npm run dev:sandbox   # API on :4310 + Vite on :4311, sample data
npm run dev           # the same against your real career-ops data
npm test              # unit and HTTP tests
npm run typecheck
npm run build
```

`CLAUDE.md` holds the project rules and the guide to the code.

## License

MIT. career-ops is by Santiago Fernández de Valderrama and contributors; this project is a separate interface for it.
