# Cloudflare Pages preview (no-cost setup)

This repository is a static HTML/CSS/JavaScript site. It does not need a framework, package installation, or a build command.

## Safety rules
- Keep the existing GitHub Pages site and its URLs live during preview.
- Connect Cloudflare Pages to this repository using the `cloudflare-preview` branch for the first test deployment.
- The `_headers` file on this branch sets `X-Robots-Tag: noindex` so the preview is not indexed as duplicate content.
- Do not merge this branch into `main` or use it as the production branch until the canonical URLs, sitemap, robots.txt, hreflang links, and Google Search Console migration plan have been updated and reviewed. Remove the preview-only `X-Robots-Tag: noindex` rule before production.
- Do not purchase a domain, enable paid services, or add billing commitments. Use the free `pages.dev` subdomain only.

## Cloudflare Pages setup
1. Sign in to Cloudflare and open Workers & Pages, then choose Create application → Pages → Connect to Git.
2. Select the `aiagentabdullah/ratelyn-fx` GitHub repository.
3. Name the Pages project `ratelyn-fx` if that project name is available.
4. For the first deployment, select the `cloudflare-preview` production branch so the preview-only noindex header remains active.
5. Choose the static/None framework preset. Leave the build command empty and set the build output directory to `.` (repository root).
6. Keep the plan on Free. Do not add a paid Workers plan, paid add-on, or custom domain.
7. Deploy, then test the generated `*.pages.dev` address on mobile and desktop, including the home page, currency conversion, history chart, Arabic page, EUR/USD page, privacy page, and sitemap.

## Before switching the public URL
A separate production migration is required. It must update canonical URLs and Open Graph URLs on every page, sitemap.xml, robots.txt, reciprocal hreflang URLs, internal absolute links, and the Google Search Console property/submission plan. Keep the GitHub Pages URL available during the transition. Do not announce the new URL or remove the old site until the production deployment and redirects/transition plan are verified.

## Current public site
https://aiagentabdullah.github.io/ratelyn-fx/
