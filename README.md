# Ratelyn FX

Independent public currency converter website.

## Current release
- Currency list and reference-rate conversion using Frankfurter API v2.
- Historical charts for 1M, 3M, 6M and 1Y using Chart.js.
- Popular currency rates against USD.
- English and Arabic interface with RTL.
- Responsive mobile layout and basic search metadata.
- Public privacy notice.

## Deploy
GitHub Pages can host this static website free of charge:
1. Repository Settings → Pages.
2. Select Deploy from a branch, branch `main`, folder `/(root)`.
3. Save and wait for deployment.
4. Public URL: https://aiagentabdullah.github.io/ratelyn-fx/

## Rate data
Frankfurter API v2 provides reference exchange rates from central banks and other official sources. Rates are not tick-by-tick market prices, executable trading prices, or remittance quotes. Update frequency depends on source publication and can be daily or several times per day. The page rechecks published rates every 15 minutes while open and when the visitor returns to the tab. This does not create intraday live market data: freshness depends on each provider's publication schedule. The visible reference date is the date supplied by the source.

## Owner analytics
Visitor measurement is not connected yet. Create a Google Analytics 4 property and web data stream for this URL, then integrate the Measurement ID in a controlled follow-up. Viewers must never see owner analytics. Do not place service-account credentials, passwords or private keys in frontend code. A real private owner dashboard requires authenticated access and a secure backend or the analytics provider's private console.

## Next production tasks
- Configure GA4 and consent management.
- Add Google Search Console and Bing Webmaster verification and submit sitemap.
- Build secure owner-only analytics access.
- Implement saved pairs, alert subscriptions and user accounts only with a secure backend.
- Add legal terms, operator contact details and jurisdiction-specific privacy disclosures.
- Perform trademark and domain clearance for Ratelyn FX before commercial use.

## Disclaimer
Exchange rates are indicative reference rates and may be delayed. Banks, card networks and money-transfer providers can apply different rates, spreads and fees. Ratelyn FX does not execute currency exchange or money transfers.