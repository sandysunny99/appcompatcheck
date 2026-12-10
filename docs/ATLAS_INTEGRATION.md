# ATLAS integration

## What exists
ATLAS 4.0 ("ATLAS — Personal Digital Intelligence") is a private Claude
artifact owned by the project owner: a single `index.html` plus a
`data.json` snapshot of one laptop's files. Its views include a radial
classification map, folder topology, file explorer, knowledge and project
views, storage treemap and sunburst, relationship matrix, organization
review, duplicates and timeline. It is read-only and uses a charcoal ramp
with one orange accent and IBM Plex fonts.

ATLAS's source and data are private: they are not copied into this public
repository and must not be.

## What is integrated so far
- **Design tokens.** The AppCompatCheck dashboard uses the ATLAS colour ramp,
  accent and fonts, so the two read as one product.
- **Shared data contract (planned).** ATLAS currently reads a static
  `data.json`. AppCompatCheck exposes endpoint data through MCP tools with
  provenance on every result. The next step is an "Endpoint" workspace inside
  ATLAS that calls `host:appcompatcheck` tools through the artifact runtime's
  `mcp` capability (see [ARTIFACT_CAPABILITY_MATRIX.md](ARTIFACT_CAPABILITY_MATRIX.md)).

## Not done (and not claimed)
- No ATLAS code runs in this repository.
- File metadata collection for approved folders (which would let ATLAS's
  file views refresh from the collector instead of a static snapshot) is not
  implemented yet.
- The unified knowledge graph and 3D landscape are not implemented here.
- Installing ATLAS as a Claude Desktop app with AppCompatCheck data has not
  been tested.

## Plan
1. Add approved-folder file metadata to the collector (names, sizes, types,
   times, hashes for duplicate candidates; never contents), behind the empty
   `approved_directories` setting.
2. Add MCP tools `list_approved_directories`, `get_directory_summary`,
   `find_duplicate_candidates`.
3. In the ATLAS artifact, add an Endpoint workspace that declares the `mcp`
   capability for those tools, keeps the existing file organizer unchanged,
   and labels every panel with collection time.
4. Run the capability tests in the matrix on the owner's Windows laptop
   before calling the integration complete.
