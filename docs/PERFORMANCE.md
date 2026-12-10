# Performance: quality modes and measurements

ATLAS claims no frame rate, GPU load or response time that was not measured on
the computer it is about. This page explains how the app measures itself and
where the measured results go.

## Quality modes

Choose a mode on **System → Performance**. The choice is stored in this browser
(`localStorage` key `atlas.quality`). It takes effect the next time the
Endpoint twin or the Knowledge network opens, because antialiasing can only be
set when a WebGL renderer is created.

| Mode | Pixel ratio cap | Antialiasing | Network node spheres | Link arrows |
| --- | --- | --- | --- | --- |
| Low | 1 | off | 6 segments | off |
| Balanced (default) | 1.5 | on | 10 segments | on |
| High | 2 | on | 16 segments | on |

The pixel ratio is the lower of the cap and the screen's `devicePixelRatio`.
Nothing else changes between modes: the same data, nodes and relations are
drawn in every mode. The 3D on/off switch and the reduced-motion preference
still apply on top of the mode.

## How the measurements work

All the timing code is in `apps/web/src/lib/perf.ts`.

- **3D rendering.** Use **Measure rendering** under the Endpoint twin or the
  Knowledge network. The camera turns once around the model (120 frames), and
  each `requestAnimationFrame` timestamp is recorded. The result lists frames
  per second over the run, the median, the 95th percentile (nearest rank) and
  the slowest frame time, and the number of frames over 50 ms ("stutters").
  The page also records the canvas size, pixel ratio, quality mode, number of
  objects and the GPU name the browser reports. The camera returns to where it
  started.
  - The turn also runs when reduced motion is on, because it starts only
    when the user presses the button.
  - If the page is hidden during the run, the result is thrown away, because
    browsers slow down hidden pages.
  - The frame rate cannot go above the screen's refresh rate. A result at the
    refresh rate means "at least fast enough for this screen", not a maximum.
  - This is the frame rate the user sees. It is not GPU time, and the browser
    gives no GPU or CPU load figures to the page.
- **Gateway response time.** **Measure gateway** sends 5 read-only requests to
  each of 6 endpoints (status, system profile, applications, processes,
  services, compatibility) and shows the median and slowest response time. The
  timings include the browser's own overhead.
- **Collector run time** is on **Collector diagnostics** (median, 95th
  percentile and maximum per source, from the collector's own run records).

The last 20 rendering results are kept in this browser only (`atlas.perf`).
**Copy report** creates plain text with the results, the browser version, the
screen size and the GPU name. It holds no inventory, file paths or user names,
and nothing is sent anywhere unless the user pastes it.

## Results

### Sandeep's laptop

Not measured yet. Results go here only after they come from **Copy report**
on the laptop, with the date and the app version.

### Development check (not laptop data)

On 2026-12-10, headless Chromium with SwiftShader software rendering on the
Linux dev container, synthetic fixture data (14 twin blocks, 260 network
nodes), 1114 × 520–560 px canvas:

| Mode, device pixel ratio | Endpoint twin | Knowledge network |
| --- | --- | --- |
| Low, 1 | 60 frames/s, median 16.7 ms, 0 stutters | 60 frames/s, median 16.7 ms, 0 stutters |
| High, 2 | 24 frames/s, median 33.4 ms, 12 stutters | 19 frames/s, median 50.0 ms, 38 stutters |

This shows that the measurement works and that the modes change the
rendering cost. It says nothing about the laptop's GPU: software rendering on
a CPU is much slower than a real GPU. The gateway timings from that run came
from mocked responses and are not shown.
