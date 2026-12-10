# Third-party notices

AppCompatCheck uses these open-source packages as installed dependencies.
No third-party source code is copied into this repository. Exact versions,
including transitive dependencies, are pinned in `uv.lock` and
`apps/web/package-lock.json`; each package's own license file ships with it.

## Runtime (Python)

| Package | Version | License | Use |
| --- | --- | --- | --- |
| [FastAPI](https://github.com/fastapi/fastapi) | 0.166.0 | MIT | Local HTTP gateway |
| [Starlette](https://github.com/encode/starlette) | 1.10.0 | BSD-3-Clause | ASGI toolkit under FastAPI |
| [Uvicorn](https://github.com/encode/uvicorn) | 0.56.0 | BSD-3-Clause | ASGI server |
| [Pydantic](https://github.com/pydantic/pydantic) | 2.14.4 | MIT | Configuration and rule validation |
| [psutil](https://github.com/giampaolo/psutil) | 7.2.2 | BSD-3-Clause | CPU, memory, disk, network, processes, services |
| [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) | 2.3.0 | MIT | Read-only MCP server |
| [pywin32](https://github.com/mhammond/pywin32) | 311 (Windows only) | PSF-2.0 | Driver file version resources |

## Runtime (dashboard)

| Package | Version | License |
| --- | --- | --- |
| [React, React DOM](https://github.com/facebook/react) | 19.3.1 | MIT |
| [uPlot](https://github.com/leeoniya/uPlot) | 1.6.32 | MIT |
| [react-force-graph-3d](https://github.com/vasturiano/react-force-graph) | 1.29.3 | MIT |
| [3d-force-graph](https://github.com/vasturiano/3d-force-graph), three-forcegraph, three-render-objects, kapsule, float-tooltip | 1.80.3 and dependencies | MIT |
| [three.js](https://github.com/mrdoob/three.js) | 0.187.0 | MIT |
| [d3-force-3d](https://github.com/vasturiano/d3-force-3d) and the d3 modules it uses | 3.0.8 | MIT / ISC |
| [ngraph](https://github.com/anvaka/ngraph.forcelayout) layout modules | 3.3.1 | BSD-3-Clause |
| [DOMPurify](https://github.com/cure53/DOMPurify) (used by float-tooltip) | 3.5.1 | Apache-2.0 (dual MPL-2.0 / Apache-2.0) |

The 3D packages are loaded only on the Knowledge network page.

## Development and CI only (not shipped)

pytest (MIT), HTTPX (BSD-3-Clause), Ruff (MIT), mypy (MIT), types-psutil
(Apache-2.0), Vite (MIT), @vitejs/plugin-react (MIT), Vitest (MIT),
TypeScript (Apache-2.0), ESLint (MIT), typescript-eslint (MIT),
eslint-plugin-react-hooks (MIT), Testing Library (MIT), jsdom (MIT), @types/three (MIT).
CI also runs actionlint (MIT), zizmor (MIT), Gitleaks (MIT),
OSV-Scanner (Apache-2.0), Semgrep (LGPL-2.1) and CodeQL (GitHub terms) as
external tools; none are bundled.

Windows data comes from operating-system interfaces (registry, CIM/WMI,
Event Log, AppX) through Python's standard library and PowerShell; no
Microsoft code is redistributed.
