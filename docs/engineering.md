# Engineering and operations

## Model provenance and evaluation

The supplied archive contained `best.pt`, training arguments, a split manifest, epoch history and test metrics. The checkpoint is YOLOv8n with one class, `person`. The manifest identifies [HIT-UAV thermal human detection](https://huggingface.co/datasets/Kiuyha/hit-uav-thermal-human-detection/tree/8f181a55f84cfbe4401a89ed715bae466eb8f345) and assigns 200 training images, 25 validation images and 25 test images. Input size is 416 × 416. The run lasted ten epochs.

| Test metric | Supplied result |
|---|---:|
| Precision | 64.91% |
| Recall | 50.62% |
| mAP50 | 58.24% |
| mAP50–95 | 21.98% |

[Raw test results](../backend/test_metrics.json) and [per-epoch training and validation data](../backend/results.csv) drive the UI. Test metrics were imported without re-estimation. Validation curves describe a different split. A low recall makes missed people a material limitation. Confidence scores are detector outputs and cannot confirm an identity or indicate injury.

### Reproduce the CPU export

Use a separate environment for the Ultralytics conversion so its OpenCV distribution stays isolated from the deployed headless package. Use only the trusted supplied checkpoint. Preserve the archive privately. Place `best.pt`, `sample.json` and all 25 test JPEGs listed under `test/images/` in the manifest, with their original basenames, in the same private directory. The [validation script](../backend/verify.py) verifies the source digest and exports only if the ONNX file is absent.

```powershell
python -m venv ..\private\validation
..\private\validation\Scripts\python -m pip install -r backend/requirements-validation.txt
..\private\validation\Scripts\python backend/verify.py ..\private
Get-FileHash ..\private\best.onnx -Algorithm SHA256
```

- Source SHA-256 `59d47f7c1fc1c392e417a09f55cbc786ec9a3de1e5bbabb71334535f5b9bd3cc`
- Deployed export SHA-256 `f13025bf3fc85c73becb060cfe2732de2ee47dfb3f594c64515b30c080d9c314`
- Ultralytics 8.4.260, static batch 1, opset 17, FP32. The model remains private. Re-exports may include different metadata. Validate new exports before updating the expected digest.
- At 0.25 confidence, IoU 0.70, square letterboxing and a cap of 100 boxes per frame, the original PyTorch checkpoint and ONNX detector gave equal counts on every held-out image. Across 89 matched predictions, the maximum absolute coordinate difference was below 0.0001 pixel and the maximum score difference was below 0.000002. This checks conversion fidelity, not detection accuracy.
- The model loads once per worker. A single worker accepts one active inference at a time. Latency covers preprocessing, inference and NMS. It excludes uploads, video decoding, tracking, annotation, network latency and startup.

### Video semantics

The console requests `POST /detect/video?stream=true` to receive newline-delimited JSON. Each record has a zero-based index, original and annotated JPEG, per-frame boxes and cumulative track count. The UI updates as results arrive after upload. CPU throughput controls analysis speed. A final done record with matching frame count enables playback and saving. A missing frame, error or interrupted response prevents saving a partial result. Omit the stream parameter for the aggregate JSON response.

Each submitted MP4 starts a new tracker. Detections are associated greedily by descending bounding-box IoU divided by frame gap, requiring IoU ≥ 0.30. A track survives up to two missed frames. Every unmatched box starts a new ID. No boxes are invented for missed frames. A repeated-frame MP4 tests continuity under compression only. No tracking accuracy benchmark was performed. Camera motion, occlusion and crossing paths can split or merge tracks. An estimated track count cannot establish the number of distinct people.

## Database

[Migration](../supabase/migrations/20261226125220_command_center.sql) creates the following tables. Each has creation/update timestamps, an owner referencing `auth.users` and owner-only RLS. No anonymous table grants are required. Profiles use the user ID as their key. Other records have UUID primary keys. The migration adds owner, recency and association indexes. Composite foreign keys prevent linking to another user's teams or missions.

| Table | Content and operations |
|---|---|
| profiles | Display name, default threshold, theme. Read and upsert own row |
| missions | Mode, priority, area, notes, context, optional manual coordinates and radius. Owner CRUD |
| rescue_teams | Team size, specialty, operator-entered availability. Owner CRUD |
| mission_assignments | Unique owner, mission and team combination. Insert or release |
| detections | One record per saved upload. JSONB boxes and generated count. Only review and manual coordinates can change |
| alerts | Pending scan notification created on a positive scan. Acknowledgment can change |
| reports | Export format, row count and time. Generated files stay in the browser |
| activity_logs | Append-only mission events from invoker triggers for mission, assignment and scan changes |

Triggers run with caller permissions. The timeline is operational history, not a tamper-proof audit log. Saved records are user-submitted. Team records do not grant other accounts access. Deleting a mission cascades to its dependent records. The UI uses completion to preserve history. Supabase Storage holds the model only. Uploads are processed transiently. No private media is served by the API.

## HTTP API

[Swagger](https://aerorescue-thermal-api.onrender.com/docs) and [OpenAPI JSON](https://aerorescue-thermal-api.onrender.com/openapi.json) describe the deployed API. Use a Supabase access token as an HTTP Bearer token for all routes except public health, model information and documentation. The API validates the token with Supabase Auth and forwards the caller's identity to PostgREST. The React app also uses the Supabase client directly under the same RLS policies for saved records, teams, assignments, preferences and reports.

| Method and route | Contract |
|---|---|
| GET /health | Readiness, model availability and runtime |
| GET /model-info | Model metadata, ten epochs and test metrics |
| POST /detect/image | Multipart field `file`, JPEG/PNG/WebP ≤ 8 MiB and 8 MP |
| POST /detect/video | Multipart field `file`, MP4 ≤ 20 MiB, 120 frames, 2,073,600 pixels/frame |
| GET /missions | Most recent user missions first |
| POST /missions | JSON fields `name`, `mode`, `area` required. Optional `status`, `priority`, `lat`, `lng`, `radius`, `context`, `notes` |
| GET /missions/{id} | Owner's mission by UUID |
| PATCH /missions/{id} | Partial mission object. Send both coordinates together |
| GET /detections | Saved scan metadata, most recent first |
| GET /analytics | Mission counts, person boxes, pending scans and total frames |
| GET /reports | Export history |

Both detection routes accept a `threshold` query parameter from 0.05 to 0.95, default 0.25. Responses include `count`, `frames`, `elapsed_ms`, `boxes`, `estimated_tracks`, `annotated` and `following_frames`. Each box has zero-based frame, original oriented image pixel bounds [left, top, right, bottom], score and optional track ID. The first JPEG is full size. Later previews are limited to 480 pixels on the longest edge. The UI numbers frames from 1. Detection does not write a database row until the operator saves.

Errors have a `detail` field. Expect 401 on missing/expired sessions, 404 on inaccessible missions, 413 on file size violations, 422 on invalid media or parameters, 429 on concurrent inference and 503 on upstream failure. Use multipart with a content length. The native list endpoints are subject to the Supabase REST row limit. The UI pages through records in batches of 500.

## Render deployment and recovery

The deployed services were created directly in Render from GitHub main. [render.yaml](../render.yaml) describes equivalent services for a new environment. Do not apply a second Blueprint over the live pair. Service settings in Render govern the current deployments.

1. Apply the migration once. For a new database, use the Supabase migration workflow or run the SQL in the SQL editor. Verify RLS and grants. Do not replay it on this existing project.
2. In the private `aero-models` bucket, upload only the verified ONNX file. Create a time-limited signed read URL for this object using an authorized Storage administrator. Keep it in the Render backend environment as `MODEL_URL`. The build checks the URL origin and digest. Renew this deployment's one-year URL before **26 December 2027**, or sooner after rotation. Redeploy to verify the new URL. A running instance reads its built artifact.
3. Use a free Python web service in Singapore with root `backend`. Set Python 3.13.14, `SUPABASE_URL`, publishable `SUPABASE_KEY`, `MODEL_URL`, lowercase `MODEL_SHA256` and `CORS_ORIGINS`. Omit `MODEL_PATH` for Render. Build with `pip install -r requirements.txt && python fetch_model.py`. Start with `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1`. Set the health path to `/health`.
4. Use a Render Static Site with root `frontend`, Node 24.19.0, build `npm ci && npm run build` and publish `./dist`. Set `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_KEY`. Frontend variables are public. Never set service-role or model URL variables here.
5. Configure Supabase Authentication with the site origin and its exact root redirect including the trailing slash. Set backend CORS to the same origin without the slash. The classroom demo keeps email/password authentication enabled and turns **Confirm email** off under **Authentication → Sign In / Providers**. Anyone can claim an unused address. Before wider use, re-enable confirmation, review previously created unverified accounts, configure [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) and test confirmation and password recovery.
6. Check both deployments and their logs. Test health, Swagger, login, a scan, mission save and report export. Changes under each service root deploy independently. For a regression, roll back the affected service to a previously working deploy and fix forward in Git. Never restore a database by replaying a destructive migration.

## Tests and troubleshooting

- Run the offline tests in the README with local environment configuration. For [authenticated CRUD checks](../backend/test_live.py), set `QA_API` to the API origin and `QA_ACCOUNT`, `QA_SECOND` to absolute paths to private JSON files containing email and password fields for two disposable users. Use only trusted test service URLs.
- Run `node tests/smoke.mjs` in frontend with Chrome installed. Set `QA_URL`, `QA_ACCOUNT`, `QA_IMAGE` and `QA_VIDEO` to the UI origin, a disposable account file, a thermal image and a five-frame MP4. Optional `QA_OUTPUT` is a private screenshot directory. The browser test creates real records. Isolate it in a disposable workspace and remove the QA accounts after testing.
- A cold Render worker may take time to answer. Retry health before resubmitting an upload. For 429, wait for the active scan. For 413 or 422, resize the image or shorten the clip.
- For MP4 previews before analysis, use H.264 with yuv420p. If the browser cannot decode the source, select **Run detection**. The API returns compact `original_frames` alongside annotations. The player loops the two silent previews together at the reported `fps` (5 fps fallback), with pause, speed, stepping and direct frame selection. Variable frame timing is approximated. Reduced motion preferences disable automatic playback.
- If authentication returns to the wrong page, check the exact redirect list and email template. If email fails, verify SMTP recipient eligibility and rate limits. For an empty dashboard, check account ownership and network responses. Never disable RLS to debug an empty query.
- If the build cannot download the model, replace the signed URL and verify its digest. Do not print signed URLs, private file paths or access tokens in logs.
- Map tiles are fetched from OpenStreetMap. The viewed area may be inferred by the tile provider. Blank maps can result from network filtering. Mission locations and scan locations are manual. No camera georeferencing is performed.
- This prototype has no dispatch integration, offline guarantees, multi-user incident sharing, sustained-load testing or independent tracking benchmark. Bound access, rate-limit requests and review data retention before broader use.
