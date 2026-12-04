# Pipeworks

Private Kiroween 2026 prototype inspired by Yahoo Pipes. Describe an app, research three candidate services for each functional step, edit a visual graph, inspect its data flow, and open a generated local app in a separate tab.

## Running and building

Node.js 22 or newer. No third-party packages are required.

- `npm run dev` starts the local preview. Supports `-- --port 4173`.
- `npm test` runs workflow, validation and export tests.
- `npm run build` embeds the browser assets in a Cloudflare Worker at `dist/server/index.js`.

Set `OPENAI_API_KEY` as a private server environment variable. Local development reads the ignored `.env.local`. The deployed key is stored in Sites runtime secrets; it is never sent to the browser or included in exported apps. Optional `OPENAI_MODEL` defaults to `gpt-5.4`.

## Vercel deployment

Run `npm run build:vercel` to prepare the frontend in `public/` and the shared API runtime. `vercel.json` routes `/api/*` to the Node.js function and allows up to 300 seconds for generation. The deployed project uses Vercel Authentication for **all deployments**, including production.

The Vercel deployment uses server-only `PIPEWORKS_BACKEND_URL` and `PIPEWORKS_BACKEND_TOKEN` to call the existing private Sites backend for research, generation and APK signing. This retains the original Android signing identity. Set these values in Vercel environment settings. Frontend files and exports contain no service credentials. The backend connection is required until native `OPENAI_API_KEY` and `ANDROID_SIGNING_IDENTITY` values are configured on Vercel. Each route uses its native credential when available.

Browser-saved projects belong to their original site address. Opening the Vercel address starts a separate browser workspace.

## What is real

`POST /api/plan` uses the OpenAI Responses API with web search and a structured output schema. It validates step types, candidate counts, HTTPS sources and required planner inputs. Requests and responses are not stored by this application server; OpenAI data handling is governed by the API account. Workflow state and generated app inputs save in browser local storage.

The canvas supports moving, editing, adding, removing and reconnecting nodes. The execution engine follows the actual graph, skips disconnected nodes and rejects cycles. The scheduler places tasks within working hours around editable busy blocks and reports overflow. Filter, short digest and output preview templates operate on local inputs.

## Connector framework

The Connections page separates recommendations from actual data access. A typed registry in `web/connectors.mjs` declares connector IDs, actions, formats and permissions. Local adapters currently support task CSV files and individual dated iCalendar events. They validate input, normalize dates/timezones and reject recurring rules rather than silently omit events. Imported sources stay in browser storage and run through the same workflow engine. Removing a source causes the associated step to fail until reimported; it never silently falls back to samples.

Generated app previews receive a local input snapshot. Downloads deliberately exclude imported input values and prior results; file-backed apps ask the user to import their files again. Previously opened snapshots or downloaded copies are not erased by removing a source from the studio.

Google Calendar, Gmail and Notion are setup-required registry entries, not live adapters. The required Sites connector-eligibility discovery operation was unavailable during this implementation. Installed ChatGPT plugins do not establish hosted access, so no connector IDs, permissions or calls were guessed. No native connector declarations have been added.

To activate account connectors, first obtain Sites eligibility for this project, then declare returned connector IDs and implement visitor-authorized actions using the platform request binding. Alternatively, a separately registered provider OAuth application and token storage would need to be implemented. Neither path has been activated. Gmail writes additionally need an explicit review/send step and duplicate-submission protection. Arbitrary third-party script installation is not supported.

## Remaining limits

External account connectors are mocked. There is no provider OAuth, real email sending, live calendar/task reads, cloud storage for user projects, or background cron execution. Local file connectors use real imported values. Recommended services describe potential fit, not installed integrations. Web recommendations can be wrong or become outdated; each candidate links to an official source for review.

App generation assembles supported templates from the workflow. It does not generate arbitrary backend code or publish generated apps automatically. Each generated app runs in a separate tab and can be downloaded as one self-contained HTML file. The source ZIP contains that exact runnable app, its workflow, source modules and static hosting instructions. No build command or GitHub account is required to use the HTML file.

The main Site remains owner-private. Changing its sharing or publishing a downloaded copy is a separate decision.
