# World history atlas: data

Seven files, each a JSON array with one record per line. The app reads them as they are; there is no build step. Run `npm run history-atlas:check` after editing to catch mistakes before they reach the site.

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
| `media` | no | Artefact pictures: `[{"src", "title", "date", "credit", "licence", "link"}]`. Only public-domain or openly licensed images, with the museum's credit line and a link to its record |
| `parts` | no | Sub-periods: `[{"id", "name", "start", "end", "summary", "sources", "media"}]`, e.g. Old, Middle, and New Kingdom. Ids start with `pt-`. Each can be opened and zoomed into like an era. They may run past the era's own dates |

Planned addition, not used yet: maps.

## events.json

Shown in the era view, in the lane of each region they involve.

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Starts with `ev-`, e.g. `ev-punic` |
| `name` | yes | As shown |
| `type` | yes | `war`, `battle`, `treaty`, `law`, `politics`, `invention`, `building`, `religion`, `voyage`, `migration`, `epidemic`, `revolution`, `genocide`, `disaster`, `climate`, or `culture` |
| `regions` | yes | One or more region `id`s |
| `start` | yes | Year |
| `end` | no | Year. Leave out for a single date, which shows as a dot |
| `startApprox`, `endApprox` | no | As for eras |
| `rank` | no | 1 headline, 2 notable, 3 detail. Opening an era shows rank 1; zooming in reveals 2, then 3. Missing means 1 |
| `parties` | no | For wars and battles: two lists of names, one per side, shown as "A and B against C" |
| `summary`, `sources` | yes | One or two sentences, and source `id`s |

## people.json

Shown in the era view as a thin line across each person's life, or reign where that is all that is known.

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Starts with `p-`, e.g. `p-ashoka` |
| `name`, `role` | yes | Name and a short role, e.g. "Maurya emperor" |
| `region` | yes | A region `id` |
| `start`, `end` | yes | Birth and death, or reign when `span` is `reign` |
| `span` | no | `reign` when the dates are a reign, not a life |
| `rank` | no | 1 headline, 2 notable, 3 detail, as for events |
| `startApprox`, `endApprox` | no | As for eras |
| `summary`, `sources` | yes | One or two sentences, and source `id`s |

## sources.json

| Field | Meaning |
|---|---|
| `id` | Key, author surname and year, e.g. `thapar1961` |
| `author` | As printed, editors marked "(ed.)" or "(eds)" |
| `title` | Book or article title |
| `publisher` | Publisher, or journal and volume for articles |
| `year` | Year of the edition used |
| `url` | Optional. A DOI or publisher link; the title becomes a link |

Prefer scholarly books from university presses, peer-reviewed articles, and standard reference works. Not Wikipedia.

## links.json

Connections between eras, usually in different regions: trade routes, conquests, migrations, and ideas. They are drawn only when one of their eras, or the link itself, is open: a thin vertical line with a dot on each era it connects. The panel of an era lists its links under "Connections".

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Starts with `ln-`, e.g. `ln-silk-roads` |
| `name` | yes | As shown |
| `type` | yes | `trade`, `conquest`, `migration`, `ideas`, `exchange`, or `conflict` |
| `start`, `end` | yes | Years; each linked era must overlap this span |
| `startApprox`, `endApprox` | no | As for eras |
| `eras` | yes | Two or more era `id`s |
| `summary`, `sources` | yes | One or two sentences, and source `id`s |

## slices.json

Time slices: what the world looked like at an anchor date. They show as small markers on the time axis; clicking one opens a panel with a short paragraph per region.

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Starts with `sl-`: `sl-1000`, or `sl-bce500` for 500 BCE |
| `name` | yes | E.g. "The world in 1000" |
| `start` | yes | The anchor year |
| `population` | yes | World population estimate as shown after "World population", e.g. "about 450 million" |
| `regions` | yes | Region `id` to one or two sentences: largest states, beliefs, what people made and traded |
| `sources` | yes | Population sources first, then the sources of the eras the paragraphs summarise |
