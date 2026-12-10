# AXP Sensor Picker

A static page that helps AXP members choose sensors (and power parts) for
high-altitude balloon and sounding rocket missions. There's no backend: the site
is `index.html` plus two JSON files, served by GitHub Pages.

```
index.html          the whole app (HTML + CSS + JS, no build step)
sensors.json        the registry: categories, mission limits, parts
drivers.json        generated: which flight_kernel files implement which part
img/                AXP logo and optional chip/board photos
fonts/              self-hosted Orbitron (SIL OFL) for the header
tools/validate.mjs  checks sensors.json (runs in CI on every PR)
tools/scan-drivers.mjs  builds drivers.json from a flight_kernel checkout
.github/workflows/  deploy.yml (Pages + kernel scan), validate.yml (PRs)
docs/kernel-notify.yml  optional workflow to copy into flight_kernel
```

## Run it locally

Browsers block `fetch()` on `file://` pages, so serve the folder:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## Add a part

Add an object to `parts` in `sensors.json`, then run `node tools/validate.mjs`.

```json
{
  "id": "ms5611",                     // lowercase; also the kernel tag id
  "name": "MS5611-01BA03",
  "category": "barometer",            // must match a categories[].id
  "manufacturer": "TE Connectivity",
  "kind": "chip",                     // "chip" or "module" (changes the drawing)
  "package": { "type": "QFN-8", "dims_mm": [5.0, 3.0, 1.0] },
  "image": "img/ms5611.jpg",          // optional; a package drawing is shown otherwise
  "summary": "Two sentences on why you'd pick this over the others in its category.",
  "datasheet": "https://...",
  "breakouts": [{ "name": "Vendor board", "url": "https://..." }],
  "interfaces": ["I2C", "SPI"],
  "supply_v": [1.8, 3.6],
  "specs": { "pressure_min_hpa": 10, "temp_min_c": -40 },
  "highlights": ["short", "chips"],
  "status": "active",                 // "active" | "eol" (eol includes NRND)
  "status_note": "",                  // optional warning line
  "notes": "",                        // optional caution line
  "axp_heritage": "",                 // optional: what AXP flew it on
  "replaced_by": [{ "id": "icm42688p", "note": "6-axis, lowest noise" }]
                                      // optional: manufacturer's recommended successor(s),
                                      // each must be another part id in the registry
}
```

Every `specs` key needs a matching entry in `spec_labels` (label and unit).
Only enter numbers you've checked against the datasheet. A missing spec
shows as "Specs missing" instead of a wrong pass or fail.

## Mission limits

`missions.hab.requirements` and `missions.rocket.requirements` drive the HAB /
Sounding rocket toggle. Each rule is

```json
{ "category": "gnss", "spec": "vel_max_ms", "op": ">=", "value": 1500, "why": "..." }
```

`category: "*"` applies to every part that has that spec. **The rocket numbers
are placeholders.** Replace them with values from the vehicle's user guide.

## Kernel driver links

Drivers are found automatically when they follow flight_kernel's naming:
`hwm/hwm_<name>.h` and `.cpp`, where `<name>` is the part's `id`. When the kernel
names a driver after a different chip than the registry entry (the RFM95W module
uses `hwm_sx1276`), list that name in the part's `kernel_names`:

```json
{ "id": "rfm95w", "kernel_names": ["sx1276"], ... }
```

For a driver that doesn't follow the naming, tag its source with the registry id:

```cpp
// @axp-sensor ms5611
// @axp-sensor bmp390, bmp388      (one file can cover several parts)
```

The scan prints a note for any `hwm_*` driver that matches no part, so new
drivers don't go unnoticed.

`deploy.yml` checks out flight_kernel's `main`, runs `tools/scan-drivers.mjs`,
and publishes the result as `drivers.json` with the site. Links are pinned to
the scanned commit, so line numbers stay correct. A scan runs on every push
here, nightly, and on demand. To update within minutes of a kernel push, copy
`docs/kernel-notify.yml` into flight_kernel.

Nothing has to be committed when the kernel changes. The committed
`drivers.json` is only a fallback for local preview. Until a scan has run
(`generated_at` is null), the page hides driver links entirely rather than
claiming a part has no driver.

## One-time GitHub setup

1. Push this repo to `UNL-Aerospace-Experimental-Payloads/sensor-registry-site`.
2. **Settings → Pages → Source: GitHub Actions.**
3. Create a fine-grained personal access token with **read-only Contents** on
   `flight_kernel` and save it as the Actions secret `KERNEL_READ_TOKEN`.
4. Optional: add `docs/kernel-notify.yml` to flight_kernel, with a
   `PICKER_DISPATCH_TOKEN` secret there (Contents read/write on this repo).

Notes:
- flight_kernel is private, so driver links only open for people with access to it.
- Pages on a *private* repo needs a paid GitHub plan. A public picker repo works on
  the free plan, and it only exposes kernel file paths, not their code.
