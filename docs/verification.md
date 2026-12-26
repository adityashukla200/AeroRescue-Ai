# Verification record

Tested application revision `2b98a13` on the Render static site and Singapore free web service. Both services were live. The application uses Supabase Auth and its hosted PostgreSQL database. Data below is from temporary QA accounts and has been removed.

| Check | Evidence |
|---|---|
| Build and readiness | TypeScript and Vite production build succeeded. Both Render deployments reached live. GET /health, /model-info, /docs and /openapi.json returned 200 |
| Authorization | GET /missions returned 401 without a session. Account B could neither read nor change account A's mission through the API. Direct table reads and deletes by B returned no matching rows. A cross-owner team assignment was rejected |
| Isolation after use | Account A saw five missions, seven scans and ten export entries across test runs. B saw zero of each. All eight application tables had RLS enabled and no anonymous SELECT grant |
| Checkpoint | All 25 manifest test images matched the original checkpoint within the tolerances in [the guide](engineering.md). One held-out image produced 13 boxes at 25% in the deployed application |
| Video | A five-frame MP4 assembled from different test images returned four frame detections. A second MP4 encoded five copies of one test image and produced 60 frame detections linked into 12 tracks. These are processing checks, not ground truth |
| Browser | Chrome at 1440 × 930 and 390 × 844. Login, reload, dashboard, create/edit/complete mission, add/edit/assign team, image and video upload, JPEG download, frame selection, review, manual map placement, filter, preferences, and logout passed. Mobile checks included horizontal overflow on landing, dashboard, video and analytics |
| Reports | PDF and CSV downloads each contained the new test mission. The application recorded both exports |
| Tests | Three pytest cases passed with the optional deployed API test enabled. The suite covers invalid media, oversized files, invalid thresholds, unauthenticated calls, tracking continuity and two-user CRUD |
| Cleanup | QA sessions were revoked, temporary users deleted and private model storage checked after cleanup |

## Classroom registration follow-up

After turning off email confirmation, a Chrome test on the deployed site registered a disposable `@example.com` address, reached the dashboard immediately, reloaded, signed out and signed in again with the same credentials. Supabase recorded no confirmation email. The test account was removed. The mailer limitation below applies to the original verification-enabled setup and to email recovery.

## Outstanding checks

The default mailer rejected the reserved example address used for registration. Confirmation and recovery email delivery were not verified. Login tests used two provisioned test accounts. Production site and redirect URLs were saved in Supabase. Real moving-drone tracking accuracy, concurrent load, other browser engines, all permutations of six mission forms, and real rescue operations were not validated.

Vite warned about two JavaScript chunks over 500 kB. The backend test client emitted a deprecation warning about its HTTP transport. Supabase's advisor flagged existing execution grants on the project's `public.rls_auto_enable()` helper and disabled leaked-password protection. These platform settings were left unchanged. Review them and configure outbound mail before wider access.
