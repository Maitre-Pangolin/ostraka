# Ostraka

A personal admin base for one developer: a place to keep todos, notes and sketches, review daily work, and see open merge requests and the current sprint at a glance.

## Content

**Todo**:
A unit of work to be done that can be marked done.
_Avoid_: Task, item, action

**Sub-todo**:
A Todo that belongs to a parent Todo; Sub-todos cannot have Sub-todos of their own.
_Avoid_: Subtask, child, step, checklist item

**Dropped**:
The state of a Todo deliberately abandoned without being done, optionally with a reason.
_Avoid_: Cancelled, deleted, archived

**Tag**:
A flat, lowercase label shared by Todos, Notes and Dev logs, created by first use.
_Avoid_: Label, category, project

**Note**:
A free-form piece of writing kept for later reference.
_Avoid_: Memo, doc, page

**Dev log**:
The record of one working day: what was done, worked on, discussed and decided. There is at most one per day.
_Avoid_: Journal, diary, daily log, worklog

**Backfill**:
Writing Dev logs for past days that have none, from their Activity sources.

**Off day**:
A weekday with no work to record, such as a holiday, kept as a Dev log marked off with an optional label so it doesn't show as missing.
_Avoid_: Day off, leave, absence

**Monthly summary**:
A month's Dev logs summed up in one file, written by the Dev log skill from that month's days.
_Avoid_: Monthly report, recap

**Week**:
Monday to Sunday, named by its ISO 8601 number ("Week 47"); Week 1 is the one holding the year's first Thursday, so it can begin in late December.
_Avoid_: Week of <date>

**Sketch**:
A quick diagram, such as a sequence or flow diagram, kept as Mermaid text that can be edited visually or as text.
_Avoid_: Drawing, diagram, whiteboard

**Snapshot**:
A commit of the content folder's history: made by the server an hour after the first change since the last one, when it stops, or on demand (a skill, a restore, a Tag change); what the app restores to.
_Avoid_: Backup, version, save

**Backup**:
A push of the content folder's Snapshots to its private remote on the work gitlab.com, made by `ostraka backup` outside the app (the app never pushes); the content is backed up when its latest Snapshot is on that remote.
_Avoid_: Sync, upload, Snapshot

## People

**Person**:
A colleague recorded in the People directory.
_Avoid_: Contact, user, member

**People directory**:
The machine-wide list of Persons and their identities in each Activity source.
_Avoid_: Address book, contacts, roster

**Team**:
The Persons flagged as members of the user's team in the People directory, matched to Jira by their account ID; the Lead section's Team tab lists their work.
_Avoid_: Squad, crew, reports

**Stub Person**:
A Person with no email who isn't ignored, usually added by picking "Add Person" for a new Mention; the `people` skill fills in their identities.
_Avoid_: Placeholder, draft person

**Mention**:
A reference to a Person in a Todo or Dev log, written `@<person id>`.
_Avoid_: Tag (a Tag is a label, not a Person)

## Work overview

**Briefing**:
The start-of-day summary of what is waiting, open and planned.
_Avoid_: Standup, welcome, digest

**Activity source**:
An external system whose recent activity feeds a Dev log or a Briefing, such as GitLab, Jira, Outlook or Slack.
_Avoid_: Integration, connector, feed

**Reference**:
A pointer from a Todo, Note or Dev log to a merge request or Jira issue, written as that system's own token: `group/project!<iid>` or `<KEY>-<number>`.
_Avoid_: Link, autolink (a Reference is stored as text, not as a URL)

**Lead**:
The section where the user, as team lead, sees the team's Jira work live: the tree of RMIs, Epics, work items and sub-tasks, and who is working on what. Nothing in it is stored in the content folder.
_Avoid_: Dashboard, board, manager view

**RMI**:
A roadmap item: the Jira issue type at hierarchy level 2, above Epics, that roots the Lead section's tree.
_Avoid_: Initiative, theme
