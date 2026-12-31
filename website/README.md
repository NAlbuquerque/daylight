# Daylight website

From this directory with Node 24.12 or newer in the 24.x series, run `npm ci` and `npm run dev`. Run `npm run check` to check types and build both static pages. Preview the build with `npm run preview`.

The website and the wall’s Settings → Help screen share the feature tour and hardware list in `../src/help/tour.ts`. Keep this file independent of Astro so the wall can bundle it with Vite. Screenshots in `src/images` come from Daylight’s 1440 × 2560 dark-mode wall preview using mock data. Keep real household data out of public screenshots.

The help page reads the app’s `../src/help/guide.ts` at build time. Assign each new topic ID to one category in `src/pages/help.astro`. The build reports missing or duplicate assignments. When hosting, include the repository files above the website directory in the build context and publish only `website/dist`. The site needs no Pi server or credentials.
