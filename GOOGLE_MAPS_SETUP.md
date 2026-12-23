# Google Maps development setup

The RouteFlow supports the no-cost Google Maps Demo Key for development. No Cloud billing account is needed for the supported demo services. Google currently documents 100 requests per supported API per day. The app limits backend requests to 90 per API per process-day by default and handles authorization errors and quota exhaustion by showing a clear unavailable state. Google enforces its own daily quota across restarts and browser sessions.

## Configure a demo key

In Visual Studio, right-click the RouteFlow project and select Manage User Secrets. Use the same valid Google Maps Demo Key in these two settings.

```json
{
  "GoogleMaps": {
    "BrowserKey": "<Google Maps Demo Key>",
    "ServerKey": "<Google Maps Demo Key>"
  }
}
```

The ASP.NET User Secrets file is outside the repository. No key is stored in source files. The browser key is necessarily sent to Google's JavaScript loader. Do not use a real production server credential as the browser key.

Supported services are Maps JavaScript API, Places API (New), Geocoding API v4 and Routes API computeRoutes. The app orders multiple pickups and deliveries locally, respecting pickup precedence, already collected parcels, weight capacity and scheduled pickup times. It uses geographic distances for the initial sequence and requests actual roads and estimated time for that sequence when the Routes service is available. When routing is unavailable, the numbered stop sequence remains available and the road estimate is omitted. No route is fabricated.

For details and current quotas, see [Get a Maps Demo Key](https://developers.google.com/maps/demo-key).

## Upgrade later

Replace the two keys with separate restricted production credentials only when you intend to use a billed Google Maps Platform account. Enable the four supported APIs, restrict the browser key to authorized websites and the Maps JavaScript API, restrict the server key to Places API (New), Geocoding API and Routes API and apply the appropriate server restriction. Set a suitable daily request limit, Cloud quotas and billing alerts. The internal optimizer can remain in place.

## Verification

Verify the configured APIs using two public locations. Demo quotas and availability can change; do not commit credentials.