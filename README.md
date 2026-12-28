#ThermoFusionFormer

ThermoFusionFormer is an AI-powered aerial search and rescue platform that leverages deep learning, drone imagery, and computer vision to detect humans in disaster-affected areas and assist emergency response teams.

**Academic prototype.** Every detection requires human review. A negative result cannot establish that an area is clear. Do not use this project for emergency dispatch or life-safety decisions.

[Open the command center](https://aerorescue-command.onrender.com) · [API health](https://aerorescue-thermal-api.onrender.com/health) · [Interactive API](https://aerorescue-thermal-api.onrender.com/docs) · [Technical guide](docs/engineering.md)

## Walkthrough

1. For the classroom demo, choose **Get started**, enter a unique address such as `rescue-demo-42@example.com` and choose a password of at least eight characters. Registration opens the dashboard immediately. Use the same address and password to sign in again. Email ownership is unverified, so use only fictional data. A dummy inbox cannot receive password resets.
2. Create a mission with a search area, priority and operational context. Choose Flood, Earthquake, Forest Fire, Landslide, Avalanche or Missing Person. The mode changes planning fields. All six use one thermal person detector.
3. Add a team and assign it on the mission page. Availability is entered by the operator and remains independent of assignments. Completing a mission preserves its assignment history.
4. Choose **Analyze footage**, supply a short MP4 or thermal still and adjust confidence. Compare annotations to the source, inspect video frames and download the selected annotated JPEG.
5. Save the scan to a mission. Verify or reject the entire scan using human judgment. Keep original media separately. The database stores boxes, scores, frame IDs, threshold, timing and review status.
6. Map only independently known coordinates. The search radius is in meters. Video totals include repeated appearances. Track counts are estimates within one clip.
7. Export a PDF or CSV from Analytics. Reports summarize all your missions, including those without scans. Never share personal or location data without authorization.

## Architecture

```mermaid
flowchart LR
  A[Operator browser] -->|HTTPS| B[Render static site / React + Vite]
  A -->|Email and password| C[Supabase Auth]
  A -->|User JWT / metadata| D[Supabase Data API]
  A -->|JWT + upload| E[Render / FastAPI]
  E -->|Validate session| C
  E -->|User JWT / missions| D
  D --> F[(PostgreSQL + RLS)]
  G[Private Supabase Storage] -->|Signed build download + SHA256| H[ONNX Runtime CPU]
  E --> H
  H -->|Boxes and annotated frames| A
  A -->|Map tiles| I[OpenStreetMap]
```

The browser uses React, TypeScript, Tailwind, a customized shadcn/ui button, Framer Motion, Lucide, Recharts and Leaflet. The service uses FastAPI, NumPy, Pillow, OpenCV Headless and the verified CPU export of the supplied Ultralytics model. No live coordinates, teams or missions are seeded. The generated drone artwork on the landing page is illustrative.

## Local installation

The repository is the `app` directory in the prepared workspace. The adjacent `private` directory holds non-public artifacts. Python 3.13 and Node 24 were used for validation. From a fresh clone, provide the private model and Supabase configuration before startup.

```powershell
git clone https://github.com/adityashukla200/AeroRescue-Ai.git app
Set-Location app
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
Set-Location frontend
npm.cmd ci
Set-Location ..
```

Use the existing ignored environment files on the prepared machine. For a new installation, edit both copies with your own Supabase project URL and **publishable** key. Set the backend model path relative to `backend` and its SHA-256 digest. Set exact frontend origins without trailing slashes. Apply [the SQL migration](supabase/migrations/20261226125220_command_center.sql) once on an empty Supabase project. See [model preparation and deployment](docs/engineering.md).

Run these in two PowerShell terminals, each starting at the repository root.

```powershell
Set-Location backend
..\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

```powershell
Set-Location frontend
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```

Open [local UI](http://127.0.0.1:5173) and [local API documentation](http://127.0.0.1:8000/docs). To send email callbacks to a local instance, add its exact root URL to your development project's redirect list. The deployed project targets the production site.

## Verification

```powershell
.\.venv\Scripts\python -m pip install pytest==9.0.2
.\.venv\Scripts\python -m pytest backend -q
Set-Location frontend
npm.cmd run build
```

The separate [engineering guide](docs/engineering.md) covers authenticated integration tests, the database schema, REST contracts, tracking, known limitations and recovery steps. Do not commit weights, signed URLs, account fixtures, original images or environment files.
