# Rumbo Sur

A phone travel guide for a route through Argentina, Uruguay and Chile: a 3D puzzle map, a live GPS guide, an AR lens and a stamp book. Plain HTML and three.js, no build step.

Open `index.html` from an https address. GPS, camera and compass need one. After the first visit it also works offline.

- Places and facts: `data.js`
- Optional day plan: `plan.js` (empty here)
- After changing any file, raise the version in `sw.js` so phones fetch the new copy.

Your location stays on the phone, except that "Wikipedia lookups" (on by default, can be switched off) sends Wikipedia rounded coordinates.

Credits: three.js (MIT), Sansita and Asap fonts by Omnibus-Type (SIL OFL), country outlines from Natural Earth, magnetic declination from the World Magnetic Model, most coordinates from Wikipedia and Wikidata.
