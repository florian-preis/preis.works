# World history atlas: data

Three files, each a JSON array with one record per line. The app reads them as they are; there is no build step. Run `npm run history-atlas:check` after editing to catch mistakes before they reach the site.

## regions.json

One record per lane, top to bottom.

| Field | Meaning |
|---|---|
| `id` | Short key used by eras, e.g. `sa` |
| `name` | Lane name as shown |

## eras.json

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Unique key, also the address of the open era (`#sa-maurya`). Lowercase letters, digits, hyphens |
| `region` | yes | A region `id` |
| `name` | yes | Name as shown on the timeline |
| `start`, `end` | yes | Years. BCE is negative (`-2600` is 2600 BCE), CE positive. There is no year 0. `2026` means "to today" |
| `startApprox`, `endApprox` | no | `true` fades that end of the bar and prefixes the date with "c." |
| `kind` | yes | `forager`, `culture`, `state`, `colonial`, or `modern`. Sets the line style |
| `summary` | no | Two or three sentences at the top of the panel |
| `sections` | no | Any of `significance`, `power`, `economy`, `society`, `belief`, `knowhow`, `contacts`, `ending` |
| `misconception` | no | A common mistaken belief and what is known instead |
| `debate` | no | What scholars still disagree about |
| `sources` | with text | Source `id`s from sources.json. Every era with text needs at least one |

Planned additions, not used yet: `media` (artefact photos and maps with credits), `events`, `people`, and `links` between eras in different regions.

## sources.json

| Field | Meaning |
|---|---|
| `id` | Key, author surname and year, e.g. `thapar1961` |
| `author` | As printed, editors marked "(ed.)" or "(eds)" |
| `title` | Book or article title |
| `publisher` | Publisher, or journal and volume for articles |
| `year` | Year of the edition used |

Prefer scholarly books from university presses, peer-reviewed articles, and standard reference works. Not Wikipedia.
