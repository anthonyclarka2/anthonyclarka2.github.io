# [jarvisclark.com](https://www.jarvisclark.com/)

Anthony Clark writes about his open source projects here. The site also has three tools you can use in the browser.

The slide rule simulator lets you move the slide and cursor on a K&E 4181-3. If you’ve never used one, the [tutorial](src/tools/slide-rule/tutorial/lessons.md) starts with 2 × 3 and shows where to read the 6. The telescope calculator works out how small a feature a telescope could resolve at a given distance. The post-quantum cryptography monitor shows what the latest checks found across services such as SSH, TLS, and email. Its results come from scheduled checks, so opening the page doesn’t probe anyone’s servers.

## Run it locally

Use Node.js 24 or later. From the repository root, run

```sh
npm ci
npm start
```

Open the local URL printed by Eleventy. It watches the source files and rebuilds as you edit. To try the slide rule lessons, visit `/slide-rule/tutorial/` on the local server.

## Editing the site

The homepage bio, contact links, and tool listings live in [landing.json](src/_data/landing.json). Articles and project pages are Markdown files in [src/articles](src/articles/) and [src/projects](src/projects/). Eleventy builds a visual page, a plain HTML version that works without JavaScript, and a Markdown copy from each one. The [authoring notes](src/docs/site/authoring.md) cover drafts, code blocks, and diagrams.

Each [browser tool](src/tools/) has its own directory for templates, scripts, and styles. If you add an asset, register it in [eleventy.config.js](eleventy.config.js) so the build copies it into the site.

## Test and publish

```sh
npm run build
npm test
```

Build first because the tests inspect the generated files in `_site/`. Development happens on `dev`. When changes reach `main`, the [Pages workflow](.github/workflows/pages.yml) builds and tests the site, deploys it to GitHub Pages, and syncs the eligible pages to Standard.site.
