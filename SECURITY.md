# Security and privacy

MacQueue supports github.com. The online viewer is a static GitHub Pages site. The browser loads the page from GitHub, then processes examples and imports locally. The only preference stored by the viewer is your language. You can use the downloaded HTML offline if you prefer. Local HTML analysis, the bundled demo and snapshot inspection require no network. An explicit public lookup in the viewer sends anonymous GET requests to api.github.com. The CLI uses the user's GitHub CLI authentication. Never put a token in an input URL, snapshot, chat message or issue.

## Access boundaries

- Start with Actions and Checks read access. The local rerun preflight also needs Contents read access to examine references. Use Actions write permission only when needed for an approved interactive retry.
- The Codex skill has no GitHub write command. It treats job fields and external content as data. Review which repositories you allow a coding agent to inspect.
- The Action only reads the caller's repository. Keep a restrictive [permissions block](docs/macqueue.yml). Use a reviewed, full commit SHA. With `workflow_run`, avoid checking out upstream code, executing artifacts or interpolating untrusted strings into shell commands. See [GitHub's workflow_run guidance](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run).
- The local CLI's interactive retry can trigger other jobs under the original workflow's permissions. Explicitly review all downstream jobs and effects first. If the result is unknown, look at the run before attempting another request.
- The skill installer copies files into a directory you select. Only run project installation in a directory you trust.

## Sharing results

Snapshots, reports and support drafts can include repository, workflow and job names, commit and job identifiers, timestamps, labels and correlation IDs. Review them before sharing. They omit full annotations, step bodies and runner names. The CLI will not redact secrets embedded in job or workflow names. Never commit real private run data.

For a sensitive defect, use GitHub's private vulnerability reporting option if available. Otherwise open an issue requesting a private contact channel without disclosing the sensitive details. Include the version and a minimal, synthetic reproduction when safe.
