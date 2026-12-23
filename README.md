# RouteFlow — Smart Delivery Management System

RouteFlow is a Lebanon-focused delivery coordination web application. It connects clients with approved couriers, lets drivers propose delivery prices, and gives administrators the tools to monitor operations. Originally developed for a 2025 Web Dynamique course, the project has evolved into a full-stack portfolio demonstration.

## Features

- Client booking with pickup and drop-off pins, address search, optional photo and scheduled pickup. No upfront quote is required.
- Nationwide dispatch to available approved drivers, conditional reservation, price and pickup ETA proposal, customer approval, and reservation expiry.
- Multi-order driver dashboard, location sharing, road routing and pickup/drop-off sequencing.
- Delivery status tracking, notifications, messaging, handoff PIN, optional proof photo, customer reviews, saved addresses and support.
- Cash on delivery and Stripe test-mode card checkout, verified payment records, history and PDF receipts.
- Admin overview, driver approval/blocking, client management, reports, promotions and support.

## Technology stack

| Layer | Technology |
| --- | --- |
| Application | C#, ASP.NET Core MVC, Razor, .NET 9 |
| Data | SQL Server / LocalDB, EF Core 9 migrations |
| Identity | ASP.NET Core Identity, cookie authentication, role authorization |
| Real time | SignalR, hosted dispatch reminder |
| Maps | Google Maps JavaScript, Places (New), Geocoding v4, Routes computeRoutes |
| UI | Bootstrap, CSS, JavaScript, Poppins, Remix Icon |
| Payments and receipts | Stripe.net 51.1, Stripe Elements Checkout Sessions, QuestPDF |

## Architecture

```mermaid
flowchart LR
  Browser[Client / Driver / Admin browser] --> MVC[ASP.NET Core MVC controllers and Razor]
  Browser <-->|SignalR| Hub[Delivery hub and reminder]
  MVC --> EF[EF Core and Identity]
  Hub --> EF
  EF --> SQL[(SQL Server)]
  MVC --> Maps[Google Maps APIs]
  MVC --> Stripe[Stripe test checkout and webhook]
```

The solution is a single MVC application. `Controllers` implement role-specific HTTP workflows, `Models` hold entities and request models, `Data` contains the EF context and geographic data, `Services` holds dispatch, routing, payment and file logic, `Views` renders Razor pages, and `wwwroot` contains client assets. Migrations retain the application's existing database schema and history.

## Repository structure

```text
Project 02 — Delivery App/
├── DeliveryApp/
│   ├── DeliveryApp.sln
│   ├── DeliveryApp.csproj
│   ├── Controllers/, Models/, Views/, Services/, Data/, Properties/
│   ├── Migrations/, wwwroot/
│   └── appsettings.json
├── Tests/
│   ├── Legacy/ (superseded workflow tests)
│   └── package.json, package-lock.json and current browser tests
├── Scripts/
│   ├── Run-DeliveryApp.bat
│   ├── Verify-DeliveryApp.ps1
│   └── DemoAccess.ps1, StripeListener.ps1, Test-StripePayment.ps1
├── Local/ (ignored; Windows-encrypted credentials and local tools)
├── Archive/ (ignored; original source archive, requirements, older screenshots and retired Leaflet assets)
├── Screenshots/
│   ├── Client/
│   ├── Driver/
│   └── Admin/
├── .gitignore
├── README.md
├── PORTFOLIO.md
├── PROJECT_AUDIT.md
├── Requirements.pdf
└── GOOGLE_MAPS_SETUP.md
```

The C# project and assembly are DeliveryApp; RouteFlow is the website product name. The solution keeps .NET 9 and ASP.NET Core MVC, the same database connection, migration identifiers and User Secrets ID.

## Local installation

1. Install a .NET 9 SDK/runtime, Visual Studio with ASP.NET workload (optional), SQL Server Express LocalDB and PowerShell. The repository targets the original course runtime. Upgrade to a supported runtime before deployment.
2. Open `DeliveryApp/DeliveryApp.sln` or switch into `DeliveryApp/` in a terminal.
3. Start LocalDB and restore dependencies.

```powershell
sqllocaldb start MSSQLLocalDB
dotnet restore DeliveryApp.sln
dotnet build DeliveryApp.sln
```

The optional `DeliveryApp/appsettings.Development.example.json` documents empty credential fields. Store actual keys in ASP.NET User Secrets. The checked-in `appsettings.json` uses Windows integrated authentication and the historical database name `DeliveryPortfolio2026`. Existing installations retain their database and User Secrets ID. New installations should use only synthetic data. Setup is restricted to `DeliveryPortfolio2026` and the separate `RouteFlowPortfolioPreview` test database.

```powershell
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:DELIVERY_ADMIN_PASSWORD = Read-Host 'Choose a unique synthetic administrator password'
dotnet run --project DeliveryApp.csproj --no-build -- --setup
Remove-Item Env:DELIVERY_ADMIN_PASSWORD
```

Use a password of at least 12 characters with uppercase, lowercase, a number and a symbol. The setup command applies migrations, creates roles and creates `admin@example.test` if absent. It does not reset existing passwords. Register client and driver accounts via Sign up; complete driver profile and approve it as administrator. Existing users can sign in with their existing credentials.

```powershell
dotnet run --project DeliveryApp.csproj
```

Open `http://localhost:52847/Account/Login`. Stop the process before rebuilding in Visual Studio.

### Visual Studio and startup script

- Open `DeliveryApp/DeliveryApp.sln`, select the **DeliveryApp** launch profile, and press F5. The profile launches the website on localhost port 52847 in Development mode.
- From the parent folder, double-click `Scripts/Run-DeliveryApp.bat`. It builds the solution, starts the app and opens the login page. Run `Scripts\Run-DeliveryApp.bat --no-browser` to start server only. Press Ctrl+C in the terminal to stop.
- Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\Scripts\Verify-DeliveryApp.ps1` from the parent folder (or execute the script from PowerShell). It restores packages, builds, validates the configured SQL database and migration status without modifying records, launches the app on a temporary local port, checks the login HTTP response and stops its own test instance. Use the documented setup command first on a fresh database.

For a separate test database, set `ConnectionStrings__DefaultConnection` in the environment to a LocalDB connection naming `RouteFlowPortfolioPreview`.

## Map configuration

In the project folder, set the following ASP.NET User Secrets through Manage User Secrets or `dotnet user-secrets set` using your own keys. The browser key is intentionally exposed to the Maps loader and should have browser/API restrictions. The server key remains in the backend. Google service availability, authorization and quotas depend on the account and key. See [Google Maps configuration](GOOGLE_MAPS_SETUP.md).

| Secret name | Purpose |
| --- | --- |
| `GoogleMaps:BrowserKey` | JavaScript road map |
| `GoogleMaps:ServerKey` | Places, Geocoding and Routes |
| `Stripe:PublishableKey` | Test-only browser checkout |
| `Stripe:SecretKey` | Test-only backend checkout |
| `Stripe:WebhookSecret` | Stripe CLI webhook signing secret |

Environment variable equivalents use double underscores, for example `GoogleMaps__ServerKey`. Never commit secrets. The backend limits requests per service using `GoogleMaps:DailyServerRequestLimit`; map failure is surfaced and bookings with valid coordinates can still be submitted. No straight line is represented as a driving route.

## Payment setup

Cash is available without Stripe. For Stripe, configure test keys only and run `Scripts/StripeListener.ps1` in PowerShell with Stripe CLI installed and authenticated to a test account. Use test cards from [Stripe testing documentation](https://docs.stripe.com/testing). Card payment is offered for delivered orders with an agreed Stripe price. Session verification checks amount, currency, metadata and test-mode status before recording payment. Stripe metadata retains the historical `project=delivery_app` integration tag.

## Workflows

| Role | Workflow |
| --- | --- |
| Client | Pick locations → submit → review driver proposal → confirm or decline → track → pay/review |
| Driver | Create profile → approval → go available → reserve request → propose price/ETA → wait for confirmation → pickup/deliver → record cash if applicable |
| Administrator | Setup-only account → approve or block drivers → monitor requests, users and reports → resolve support |

Available → Awaiting price → Awaiting customer confirmation → Confirmed → Heading to pickup → Arrived at pickup → Picked up → Out for delivery → Arrived at destination → Delivered. Expired/declined reservations return to Available. Canceled and legacy records remain supported.

## Screenshots

Real application captures have account identifiers concealed in the publication copy.

These 1440 × 1000 captures come from the running application using existing Client, Driver and Administrator accounts. Verified display names appear in the screenshot navigation headers in place of login emails; names are visible in the profile pages. Account contact information and other sensitive details are masked. The display-name substitution is applied only during capture. The booking route is an actual Google driving route between public Beirut landmarks, previewed without creating an order. The working database contained no deliveries and the selected driver's profile was pending approval, so assignment and payment screens show their real current states.

| Capture | View |
| --- | --- |
| Client | [Dashboard](Screenshots/Client/02-client-dashboard.png) · [Driver directory](Screenshots/Client/03-driver-directory.png) · [Profile](Screenshots/Client/09-client-profile.png) · [Delivery management](Screenshots/Client/06-delivery-management.png) · [Payment history](Screenshots/Client/07-payment-history.png) |
| Maps | [Live driving route](Screenshots/Client/05-real-driving-route.png) · [Alternative route](Screenshots/Client/05b-alternative-driving-route.png) |
| Driver | [Dashboard](Screenshots/Driver/01-driver-dashboard.png) · [Profile](Screenshots/Driver/02-vehicle-and-profile.png) |
| Administrator | [Dashboard](Screenshots/Admin/01-admin-dashboard.png) · [Driver management](Screenshots/Admin/03-driver-management.png) · [Reports](Screenshots/Admin/05-operations-report.png) |

![Client booking with actual Google road route and travel estimate](Screenshots/Client/05-real-driving-route.png)

![Client dashboard](Screenshots/Client/02-client-dashboard.png)

![Driver dashboard](Screenshots/Driver/01-driver-dashboard.png)

![Driver profile with display name and protected private fields](Screenshots/Driver/02-vehicle-and-profile.png)

![Administrator dashboard](Screenshots/Admin/01-admin-dashboard.png)

See the role folders in [Screenshots/](Screenshots/), the [portfolio description](PORTFOLIO.md), [technical audit](PROJECT_AUDIT.md) and [requirements](Requirements.pdf).

## Tests and limitations

Browser and functional scripts live in `Tests/`. They use Playwright Core and Chrome, with local test credentials supplied through environment variables. Install dependencies from the parent directory with `npm ci --prefix Tests`. Run individual test scripts with `node Tests/<test>.cjs`. The default test URL is `http://localhost:52848` and an override can be set with `DELIVERYAPP_TEST_URL`. Use the separate `RouteFlowPortfolioPreview` LocalDB database; never run mutating tests against the working database. Test results are generated in ignored `Tests/TestResults/`. The 14 current browser tests passed after updating outdated assertions, while six superseded tests remain in `Tests/Legacy/` as historical references. The audit records the full run and individual results. Use `Scripts/DemoAccess.ps1` to access locally encrypted demo credentials in `Local/`; never commit the credential files. See the audit for the actual verification and remaining limits. Run tests against a disposable database: many scripts create or modify delivery records. The app is a local portfolio demonstration, with external API availability and security hardening still required for public deployment.

Repository publication is pending owner approval.










