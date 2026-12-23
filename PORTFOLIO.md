# RouteFlow — Smart Delivery Management System

## Portfolio overview

A full-stack delivery management web application for clients, drivers and administrators in Lebanon. The project began as a 2025 Web Dynamique course project and evolved into a coordinated delivery workflow with nationwide dispatch, driver-proposed pricing, real-time events and road-based route planning.

## Problem and solution

Clients need a simple way to request a courier and understand the proposed fee. Drivers need to manage several deliveries without duplicate assignment. Administrators need centralized operational visibility. RouteFlow connects all three roles to a shared SQL Server database and provides a workflow from booking through delivery and payment.

## Technologies

C#, ASP.NET Core MVC and Razor, Entity Framework Core, SQL Server, ASP.NET Identity, SignalR, Google Maps APIs, Stripe Elements and Stripe.net, QuestPDF, Bootstrap and JavaScript.

## Technical challenges and solutions

| Challenge | Approach |
| --- | --- |
| Concurrent driver acceptance | Conditional SQL update reserves an available order once; row versions protect subsequent state changes. |
| Pricing agreement | Separate proposed and agreed price fields, a reservation deadline and customer confirmation gate. |
| Multi-order navigation | Internal pickup-precedence route sequencing, with road geometry requested through Google Routes. |
| Live updates | SignalR groups and user events, persisted notices, location updates and hosted reservation reminders. |
| Payment integrity | Test-mode Stripe Checkout Sessions, signed webhooks, verified amount and metadata, PDF receipts. |
| Access control | Identity roles, server-side resource ownership checks, anti-forgery tokens and protected handoff PIN. |

## Demonstrable features

- Unified crimson-and-white responsive role dashboards.
- Request delivery with pickup/drop-off, photo, schedule and parcel description.
- Driver reserve/propose and customer confirm/decline workflow.
- Independent order statuses and multi-delivery routing.
- Administrator moderation, delivery overview, reporting and support.
- Cash or test-card payment, receipts and customer feedback.

## Presentation walkthrough

1. Sign in using a synthetic client account and open New delivery.
2. Select two public locations in Lebanon and submit a request.
3. Sign in as an approved driver, reserve the request, and send a price and pickup ETA.
4. Confirm the proposal as client; proceed through pickup and delivery as driver.
5. Show payment history, PDF receipt, then administrator dashboards.

## Authentic application captures

The selected screenshots are taken from the actual local application, with verified account display names replacing the login email in screenshot navigation headers and sensitive account fields masked. The display-name substitution is applied only during capture. The route preview returned actual road distance, duration and alternatives. There were no deliveries in the working database, and the selected driver account was awaiting approval. Active multi-order navigation and completed payment screenshots therefore cannot be captured from these accounts without changing their data.

![Live route and driving time](Screenshots/Client/05-real-driving-route.png)

![Client dashboard](Screenshots/Client/02-client-dashboard.png)

![Driver dashboard](Screenshots/Driver/01-driver-dashboard.png)

![Driver profile with actual display name](Screenshots/Driver/02-vehicle-and-profile.png)

![Administrator dashboard](Screenshots/Admin/01-admin-dashboard.png)

![Delivery reports](Screenshots/Admin/05-operations-report.png)

Browse all [Client](Screenshots/Client/), [Driver](Screenshots/Driver/) and [Admin](Screenshots/Admin/) captures. See [PROJECT_AUDIT.md](PROJECT_AUDIT.md) for the previously verified delivery, route optimization and test payment workflow.

## GitHub repository

Repository name: `RouteFlow` · Publication pending owner approval. No public URL is assigned yet. The source is prepared for a local development demonstration; the database, credentials and real user data remain private.




