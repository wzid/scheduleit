# Benchmark, version 2

**Frozen**, like `bench/`. The SHA-256 of every file is recorded in `docs/PERFORMANCE.md`.

Version 1 (`bench/`) is unchanged and still right for loading pages and creating events. Its editing
steps cannot run on the new interface (4ca780d), because the site itself changed there:

- Escape with unsaved times now asks "Discard changes?". Version 1 waits for the grid to come back
  by itself and times out.
- The name form no longer talks to the server. A person is created when their times are saved.
  Version 1 looks for the old form (`?/addUser`).

Version 2 replaces only those steps (`interactions.mjs`) and works on both interfaces. `run.mjs` is a
copy of version 1's with other imports; network, pages, floor, load metrics and report are imported
from `bench/`.

| metric                                           | difference from version 1                                     |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `startEditing`, `dragCpuPerMove`, `dragLatency…` | none                                                          |
| `stopEditing`                                    | if the site asks first, timed from the click on "Discard"     |
| `nameToGrid`                                     | what version 1 called `addPerson`: submit the name → edit     |
| `save`                                           | new: click on Save → everybody's availability is shown again  |
| `addPerson`                                      | `nameToGrid + save`: both waits, wherever the server comes in |

```bash
node bench-v2/run.mjs --targets before=4ca780d,after=HEAD,floor --rounds 10
node bench/report.mjs bench-results/<file>.json --spread
```
