# Rumbo Sur

A phone travel guide for a route through Argentina, Uruguay and Chile: a 3D scale-model map, a live GPS guide, an AR lens with photo pins, and a list of places visited. Plain HTML and three.js, no build step.

Open `index.html` from an https address. GPS, camera and compass need one. After the first visit it also works offline.

- Places and facts: `data.js`
- Photos, photographers and licences: `photos.js` (loaded from Wikimedia Commons, kept on the phone once seen)
- Optional day plan: `plan.js` (empty here)
- After changing any file, raise the version in `sw.js` so phones fetch the new copy.

Your location stays on the phone, except that "Wikipedia lookups" (on by default, can be switched off) sends Wikipedia rounded coordinates.

Credits: photographers as listed in `photos.js` and shown on each photo, three.js (MIT), Archivo typeface by Omnibus-Type (SIL OFL), country outlines from Natural Earth, magnetic declination from the World Magnetic Model, most coordinates from Wikipedia and Wikidata.
