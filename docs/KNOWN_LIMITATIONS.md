# Known limitations

- **Not validated on the owner's Windows 11 laptop yet.** CI runs the
  collectors on Windows Server 2025; client editions, battery behaviour and
  sleep/resume still need a manual check.
- **Claude installed app not tested.** Whether an installed artifact can reach
  the local MCP server (`host:` servers) or `127.0.0.1` is documented in part
  and unverified in practice.
- **`.mcpb` install untested.** The package builds and validates, and its
  server runs, but it has not been installed in Claude Desktop yet.
- **No file intelligence.** Approved folders are configurable but nothing
  reads them yet, so ATLAS still relies on its static snapshot.
- **No external advisory feeds.** Compatibility findings come only from
  rules you install. Nothing checks Microsoft Release Health, NVD, OSV or
  vendor notes automatically.
- **Event coverage is narrow:** application crashes/hangs/WER and System
  critical/error events. No Windows Update history or Reliability Monitor.
- **GPU utilisation is not sampled**; only GPU model and driver.
- `Win32_VideoController.AdapterRAM` caps at 4 GiB; larger GPUs are flagged
  as capped instead of reported wrongly.
- **Database not encrypted at rest**; rely on BitLocker. Software running as
  the same user can read the token and database.
- **Settings are edited in `config.json`**, not in the dashboard.
- The collector runs only while its window is open; no service or autostart.
- The collector and gateway are not signed binaries; they run from source
  through uv.
- Legacy secrets remain in git history until the owner rotates them (history
  rewrite not approved).
- **The 3D views** load three.js (149 kB gzipped) the first time one opens,
  and the Knowledge network loads another 265 kB. On the owner's laptop
  (Intel integrated graphics, Balanced quality) the twin runs at 61 frames/s,
  but the network with 664 nodes runs at only 24 frames/s, which looks
  choppy while it turns (docs/PERFORMANCE.md). The browser gives no GPU or
  CPU load figures. The 3D canvases need a mouse or touch;
  keyboard users use the tables under them (the twin's toolbar buttons are
  keyboard reachable, but rotating and focusing a block in the canvas are not).
- **The twin's hardware view is conceptual.** Part positions and shapes are a
  fixed layout, not the real board, and it shows no temperatures, fan speeds
  or health values because the collector does not read them.
- **The pre-update check only re-reads the rules at another build.** It uses
  the inventory as last collected and cannot see what an update would add or
  remove, so "nothing new matches" does not mean the update is safe.
- **Incident grouping is by time and identity only.** Repeats of the same
  event less than 30 minutes apart form one incident. Inventory changes are
  only known to have happened between two snapshot times, and changes listed
  with an incident are not shown to have caused it.
- **Database schema 2.** This version adds the `collector_runs` table to an
  existing database automatically and changes nothing else. An older version
  of AppCompatCheck refuses a database that a newer one has opened; go back to
  the newer version, or start with a new data directory.
