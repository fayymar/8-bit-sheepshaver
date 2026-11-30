# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or `gh issue edit <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh issue create --blocked-by <n>,<n> ...` or `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+). Older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Count open blockers**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (open blockers only; 0 means startable). `gh issue view <n> --json blockedBy` also lists closed blockers, so filter it: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: post the explanation with `gh issue comment <number> --body "..."`, then `gh issue close <number>`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits 0.

Infer the repo from `git remote -v`; `gh` does this automatically when run inside a clone.

File issues only into the user's own repo. Never file into `mattpocock/skills` (the repo these skills come from) unless the user owns it. In a fork, `gh` can default to the upstream parent, so before the first `gh issue create` of a session, check the target with `gh repo view --json nameWithOwner` and confirm it with the user if it is not their repo.

## Fallback: REST via `gh api`

Use this when the `gh issue` / `gh pr` / `gh repo view` commands above fail. Typical case: a cloud or sandboxed Claude Code session where GitHub **GraphQL is blocked** (those commands use GraphQL) but **REST works**. `gh api` talks REST and `{owner}` / `{repo}` are filled in from the `git remote` of the current directory. Everything below uses REST only. The read-only calls were checked against this repo.

- **Check the target repo** (instead of `gh repo view`): `gh api repos/{owner}/{repo} --jq .full_name`. Same rule as above: confirm it is the user's own repo before the first write of a session.
- **Create an issue**: `gh api repos/{owner}/{repo}/issues -f title="..." -F body=@- -f 'labels[]=needs-triage' <<'EOF'` followed by the body and a line with `EOF` (`-F body=@-` reads the body from stdin, so multi-line text and quotes are safe). Add more `-f 'labels[]=...'` for more labels. The response includes `number` and `id` (the database id, needed for sub-issues and blocking).
- **Read an issue**: `gh api repos/{owner}/{repo}/issues/<number>` for the body, labels and state, and `gh api --paginate repos/{owner}/{repo}/issues/<number>/comments --jq '.[] | {user: .user.login, body}'` for the comments.
- **List issues**: `gh api -X GET --paginate repos/{owner}/{repo}/issues -f state=open -f labels=<label>[,<label>] --jq '[.[] | select(.pull_request | not) | {number, title, labels: [.labels[].name]}]'`. This endpoint also returns PRs, hence the `select(.pull_request | not)`. Drop `-f labels=...` to list all; use `-f state=all` or `closed` for other states.
- **Comment on an issue**: `gh api repos/{owner}/{repo}/issues/<number>/comments -F body=@-` with the text on stdin (or `-f body="..."` for one line).
- **Apply a label**: `gh api repos/{owner}/{repo}/issues/<number>/labels -f 'labels[]=<label>'`.
- **Remove a label**: `gh api -X DELETE repos/{owner}/{repo}/issues/<number>/labels/<label>` (URL-encode the label if it contains spaces or `:`; a 404 means the label was not on the issue).
- **Close**: post the explanation first (see **Comment on an issue**), then `gh api -X PATCH repos/{owner}/{repo}/issues/<number> -f state=closed -f state_reason=completed` (use `not_planned` for won't-fix). Reopen with `-f state=open`.
- **Assign**: `gh api repos/{owner}/{repo}/issues/<number>/assignees -f 'assignees[]=<login>'`. `@me` is not understood by the API; get your login with `gh api user --jq .login`.
- **Sub-issue**: `gh api --method POST repos/{owner}/{repo}/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`. List a parent's children with `gh api --paginate repos/{owner}/{repo}/issues/<parent>/sub_issues`.
- **Blocking**: `gh api --method POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`. Count open blockers with `gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by`. Get a database id with `gh api repos/{owner}/{repo}/issues/<n> --jq .id` (not `#number` and not `node_id`).
- **Create a label** (if missing): `gh api repos/{owner}/{repo}/labels -f name=<label> -f color=<hex> -f description="..."` (or `gh label create`, which is also REST). List labels with `gh api --paginate repos/{owner}/{repo}/labels --jq '.[].name'`.
- **Read a PR** (only if the PR flag below is `yes`): `gh api repos/{owner}/{repo}/pulls/<number>`, its comments `gh api --paginate repos/{owner}/{repo}/issues/<number>/comments`, review comments `gh api --paginate repos/{owner}/{repo}/pulls/<number>/comments`, the diff `gh api repos/{owner}/{repo}/pulls/<number> -H 'Accept: application/vnd.github.diff'`.

If both GraphQL and REST are unavailable (`gh` not found or not authenticated), do not look for another route to the GitHub API: tell the user and fall back to writing the issue text for them to file by hand.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view <number>`, then `gh pr view <number> --comments` (off a TTY, `--comments` prints only the comments, not the body), and `gh pr diff <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view 42` and fall back to `gh issue view 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list the map's open sub-issues with no assignee and no open blocker, in map order; the first wins. `gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`. Without sub-issues, read the children from the map's task list instead, and drop any with an assignee or an open issue in its `Blocked by` line.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
