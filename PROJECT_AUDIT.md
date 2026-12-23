# RouteFlow — Project audit

## Scope and architecture

Reviewed the existing MVC application, EF migrations and models, role controllers, dispatch and routing services, Stripe checkout, shared layouts and browser test scripts. RouteFlow is a single-process modular application backed by SQL Server. Existing migration identifiers and database names were deliberately retained for compatibility. The source project, assembly, namespaces, solution and launch profile use DeliveryApp. The website retains the RouteFlow product brand.

## Implemented functionality

| Area | Code evidence | Scope |
| --- | --- | --- |
| Authentication | `AccountController`, `Program.cs` | Identity registration/sign-in, roles, lockout and account state checks. |
| Client booking | `ClientController.Create`, `DecideOffer` | Coordinate and parcel validation, optional JPEG photo, scheduled pickup, no initial quote; version and expiry checks. |
| Driver dispatch | `DriverController.AcceptRequest`, `ProposePrice` | Conditional assignment, multiple active jobs, offer and reservation expiry. |
| Delivery lifecycle | `DriverController.UpdateTaskStatus`, `Tasks.NextSteps` | Independent status transitions, PIN/proof and recorded collection. |
| Realtime | `DeliveryEvents`, `DeliveryHub`, `DispatchReminder` | Authenticated hub, role group events, user notifications and GPS updates. Online availability is application state; connections and device GPS depend on the browser. |
| Maps | `MapService`, `DeliveryRoutePlanner`, `google-map.js` | Google geocoding, search, real route geometry, alternatives, off-road endpoint checks and internal sequence optimization. |
| Payments | `StripePayments`, `StripeController`, `PaymentsController` | Test-mode Stripe Elements, signature verification, order-backed payment state, cash and PDF receipts. |
| Admin/support | `AdminController`, `DeskController` | Approvals, blocks, reports, support, chat, promotions and document access. |

## Security review

- Identity password hashing and role-based authorization, anti-forgery validation for unsafe MVC actions, user-scoped database access, model validation and EF concurrency tokens are present.
- Stripe service only enables test keys, checks signed webhooks and validates session amount, currency, order metadata and mode. It stores provider identifiers and verification timestamps rather than raw card data.
- Google server and Stripe private keys are external configuration. Browser Google and Stripe publishable values are intentionally public to their client libraries. Existing User Secrets ID is retained to preserve local configuration.
- Handoff PINs use ASP.NET data protection, retry counters and expiry controls. File uploads have type/size checks and protected download endpoints.
- Local development uses integrated SQL authentication and loopback HTTP. Public hosting requires TLS, securely persisted data protection keys, least-privilege SQL credentials, secure cookie review, rate limiting, monitoring and data retention policy. No independent penetration test has been performed.
- The repository excludes encrypted local demo access files, IDE state, app-generated uploads, local backups, local configuration and build output. Database records are external to source control.

## Database structure

| Tables | Purpose |
| --- | --- |
| `AspNetUsers`, `AspNetRoles` and related Identity tables | Accounts and authorization |
| `Clients`, `Drivers`, `Pricings` | Profiles, availability, rates and latest driver coordinates |
| `Tasks` | Delivery state, pickup/drop-off, optional driver, proposal, agreed price, route information, payment state and row version |
| `DeliveryAudits`, `DispatchSettings` | Status audit and reminder configuration |
| `Messages`, `Notices`, `Tickets` | Delivery conversations, notifications and support |
| `Addresses`, `Favorites`, `Promotions` | Saved locations, favorite drivers and promotions |
| `Uploads` | Protected delivery proof / driver documents |

The historical `DeliveryPortfolio2026` SQL database is preserved. Migrations include the original 2025 schema and subsequent identity/workflow, location, operations, Stripe, assignment, offer and nationwide dispatch revisions.

## Known issues and limits

- .NET 9 is retained for the original project; move to a supported runtime before public deployment.
- The demo Maps key and road data have quotas and coverage limitations. The local route optimizer is heuristic, not a guaranteed global optimum. Browser geolocation requires permission and a supported secure context.
- The current in-process SignalR/dispatch service has no distributed backplane or durable background queue. Horizontal scaling needs additional infrastructure and concurrency/load testing.
- Stripe is intentionally test-only. No live billing, refunds, disputes, payout or production compliance process is implemented.
- There is no configured public email delivery or recovery provider. Data protection, backup/restore and privacy policy require review before hosting.
- Historical browser scripts may assume demo accounts, older workflow steps, or specific loopback ports. Use a disposable database and review prerequisites before execution.

## Verification

The renamed Visual Studio solution restores and builds with SDK tooling. NuGet vulnerability-feed access was unavailable in the managed environment (NU1900), so a current dependency audit is unverified. Source review is not a substitute for fresh external API or end-to-end load tests. The renamed application ran against the separate `RouteFlowPortfolioPreview` LocalDB database. Fresh migrations and account setup succeeded after allowing this one explicitly named preview database. The original `DeliveryPortfolio2026` records were not used or modified during these tests.

### Local browser verification

- Passed: client registration, driver registration and profile save, administrator sign-in and driver approval, client/driver/admin dashboards, New Delivery page and mobile client viewport without horizontal overflow.
- Passed: current Google road map and a real driving route between public Beirut coordinates (33.90003, 35.48238) and (33.89680, 35.50670). The map displayed 3.28 km and 10 minutes with returned road geometry.
- Passed: submitting a synthetic booking created an Available delivery in the isolated database; it appeared in tracking.
- Stripe test checkout, concurrency races, offer confirmation/expiry and complete delivery lifecycle were inspected in code but not rerun in this renaming pass. Existing test scripts are retained. No live payment was made.
- Eight screenshots capture the local synthetic demonstration. The four-page requirements PDF was rendered and visually checked.

## Future improvements

Supported .NET upgrade; CI with disposable SQL test database and current browser suite; multi-instance messaging and durable dispatch queue; telemetry; measured routing benchmarks; production secrets, security and privacy review; accessibility and cross-browser testing.


### Final repository path verification

The solution was rebuilt from the earlier RouteFlow/RouteFlow directory. Restore and compilation succeeded with zero warnings and errors. The renamed application started and the sign-in page returned HTTP 200 with the new full product title. The test instance was stopped. The earlier transient NuGet audit-feed warning did not recur on the final restore. The original project folder was locked by the active workspace, so its source and local configuration were moved into the new repository; the old generated directories are outside the repository.


## DeliveryApp organization verification

- Final parent: `Project 02 — Delivery App`; source, assembly, project and solution: `DeliveryApp`. RouteFlow branding is preserved. The existing SQL database, User Secrets ID and migration identifiers are unchanged.
- Detected ASP.NET Core MVC (`Microsoft.NET.Sdk.Web`), target framework `net9.0`; installed .NET SDK and ASP.NET Core runtime support the target.
- `Verify-DeliveryApp.ps1` passed package restore, Debug compilation (0 warnings, 0 errors), read-only SQL connectivity and migration checks, and HTTP 200 from the temporary local web instance.
- `Run-DeliveryApp.bat --no-browser` passed on the standard Visual Studio launch profile and port 52847. Client, Driver and Administrator login and dashboard access passed with existing local accounts. Actual Google road routing between the public Beirut test points returned 3.28 km and 10 minutes. No new delivery or external payment was created during these tests.
- The launch profile opens the sign-in page in Visual Studio. The profile was verified through the batch launcher using the same settings; an interactive IDE F5 session was not run. All test processes were stopped.
- Public portfolio screenshots, private account captures and original requirements PDF are retained. Legacy screenshots are excluded from publication. No source was pushed or published.

The obsolete solution wrapper was removed. A locked Visual Studio cache remains in the former source directory, which is ignored, and the previous RouteFlow parent is empty but locked by the workspace. The active solution and all project content are in DeliveryApp.


## Professional organization and full regression run

### Source and supporting files

The application directory now contains only the ASP.NET MVC source (`Controllers`, `Models`, `Views`, `Services`, `Data`, `Migrations`, `Properties`, `wwwroot`), `Program.cs`, configuration, project/solution and ignored generated `bin`/`obj` output. Geographic resources, migrations, application configuration and the Google/Stripe integration remain in place. The unused Leaflet vendor files, including their license, were preserved in `Archive/Leaflet` and its inactive attribution selectors removed from booking styles.

- `Tests/`: all twenty original browser scripts, a small output-path helper, npm package and lock file. Fourteen tests cover current workflow and six superseded scripts are retained in `Tests/Legacy/`. Generated results and node_modules are ignored.
- `Scripts/`: relocated launcher, verification, demo access and two Stripe scripts; project, test, credential and local executable paths updated. The payment test launcher defaults to the isolated preview database rather than the working database.
- `Local/`: three existing Windows-protected XML demo credential files, local IDE user settings, and local Stripe and EF CLI installations. The requested local HTML files were not present; the XML files are the actual credential format.
- `Archive/`: original ZIP, original requirements PDF, old scaffolding text, historical screenshots and retired Leaflet assets. Public screenshots are categorized in Client, Driver and Admin; private screenshots remain in ignored `Screenshots/Local/`. No archival content was deleted.
- The root retains project README, portfolio, audit, current requirements PDF, Google Maps setup and .gitignore. Private folders and artifacts are excluded.

### Regression results

All twenty original browser scripts were attempted on the isolated `RouteFlowPortfolioPreview` database with synthetic accounts, orders and test-only Stripe payment. Initial execution passed eleven scripts. Three current tests needed updated expectations and deterministic fixtures for the current nationwide workflow and passed on rerun. No existing working-database delivery or payment data was changed by these tests.

| Current test | Final result |
| --- | --- |
| login-tabs | Pass – authentication and expired-session behavior |
| ui-review | Pass – Client, Driver and Admin pages at desktop, tablet and mobile widths |
| google-demo | Pass – map, address search, geocoding and route readiness |
| google-route | Pass – exact selected endpoints, polyline, drag and quota/error handling |
| map-visual | Pass – crimson markers and route colors |
| lebanon-route-review | Pass – Lebanese city and rural routes and invalid-coordinate handling |
| internal-optimizer | Pass – three orders and pickup precedence |
| driver-map | Pass – selected order, route clearing, driver GPS and marker colors |
| navigation-route | Pass – live remaining distance, rerouting and pickup transition |
| offers | Pass – route failure still allows booking, atomic driver reservation, decline, agreed price lock, status transitions and simultaneous active orders |
| dispatch | Pass on rerun – concurrent first-reservation result 200/409 and price-confirmation gate |
| shared-map-review | Pass on rerun – the same route displayed for Client, Driver and Admin, 6.47 km and 18 minutes with three alternatives |
| navigation | Pass on rerun – desktop shortcuts, mobile menus, driver availability and admin reporting |
| payment | Pass – invalid webhook rejection, secure Stripe fields, declined card, successful test retry, PDF receipt and payment history |

Historical scripts retained in `Tests/Legacy/`: `advanced` (retired area/profile link), `maps` (Leaflet map selector), `planner` (retired manual matching controls), `rural` (older booking/quote expectations), `workflow` (retired price and coverage form), `locations` (location lookups completed but old workflow timed out). These scripts were run and did not pass the current application; they remain available for historical review. Current suite: 14 of 14 passed. No live Stripe payment or public service deployment occurred.

The relocated `Scripts/Verify-DeliveryApp.ps1` restored NuGet, compiled with 0 warnings and 0 errors, checked existing SQL connectivity and applied migration status, and verified the login page HTTP 200. The relocated batch launcher passed with the normal `DeliveryApp` launch profile at localhost:52847. All test instances were stopped. No GitHub operation was performed.

Final verification after archiving the unused Leaflet assets again passed with 0 warnings, 0 errors, current SQL migrations and HTTP 200. The formerly locked Visual Studio cache and obsolete source-folder wrapper were removed successfully during this cleanup.

