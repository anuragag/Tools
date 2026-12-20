// Rumbo Sur: every stop, place and fact. Edit freely; the app reads this file at start.
// Place: [id, stop, name, lat, lon, model, trigger radius in metres, [facts], look-for, approximate pin?]

export const STOPS = [
  { id: 'igu', name: 'Iguazú', country: 'Argentina', lat: -25.66, lon: -54.47, model: 'falls', ground: 'jungle', by: 'air' },
  { id: 'bue', name: 'Buenos Aires', country: 'Argentina', lat: -34.604, lon: -58.385, model: 'obelisk', ground: 'city', by: 'air' },
  { id: 'col', name: 'Colonia', country: 'Uruguay', lat: -34.4726, lon: -57.8495, model: 'lighthouse', ground: 'port', by: 'sea', side: true },
  { id: 'cht', name: 'El Chaltén', country: 'Argentina', lat: -49.32, lon: -72.93, model: 'fitz', ground: 'andes', by: 'air' },
  { id: 'cal', name: 'El Calafate', country: 'Argentina', lat: -50.37, lon: -72.6, model: 'glacier', ground: 'ice', by: 'road' },
  { id: 'tdp', name: 'Torres del Paine', country: 'Chile', lat: -51.2, lon: -72.8, model: 'torres', ground: 'steppe', by: 'road' },
  { id: 'puq', name: 'Punta Arenas', country: 'Chile', lat: -53.15, lon: -70.85, model: 'penguin', ground: 'strait', by: 'road' },
  { id: 'scl', name: 'Santiago', country: 'Chile', lat: -33.437, lon: -70.645, model: 'skyscraper', ground: 'valley', by: 'air' }
];

const P = [
  // Iguazú
  ['falls', 'igu', 'Iguazú Falls', -25.68667, -54.44472, 'falls', 1600, [
    'This is the largest waterfall system in the world. Around 275 separate falls pour over 2.7 km of cliff, and the count changes with the level of the river.',
    'The name is Guaraní: y means water and ûasú means big. Most of the falls are on the Argentine side, so here you walk above them, below them and almost into them.',
    'In the Guaraní legend, a river god fell for a girl named Naipí. When she fled by canoe with Tarobá, he slashed the river in two to stop them. The falls are the scar.'],
    'A full rainbow. The lower circuit has the best odds on a sunny morning.'],
  ['throat', 'igu', "Devil's Throat", -25.6957, -54.4361, 'throat', 500, [
    'The river drops about 80 metres into this horseshoe-shaped canyon from three sides at once. You can feel the railing hum.',
    'The border between Argentina and Brazil runs right through the spray.',
    'Great dusky swifts nest on the rock behind the falling water. They fly straight through the curtain to get home, where almost nothing can follow them.'],
    'Small dark birds diving into the water and not coming out.'],
  ['jungle', 'igu', 'Iguazú rainforest', -25.6815, -54.4548, 'coati', 900, [
    'This is the Atlantic Forest, not the Amazon. It once covered much of the Brazilian coast, and only scattered pieces are left. Jaguars still live in this one.',
    'The ring-tailed animals on the paths are coatis, cousins of raccoons. They are cute, fast and expert lunch thieves, and they bite. Keep food zipped away.',
    'More than 400 kinds of bird live in the park, including five kinds of toucan.'],
    'A toco toucan: black body, white bib, giant orange beak.', 1],
  ['three', 'igu', 'Three Frontiers', -25.5925, -54.59306, 'three', 700, [
    'Stand here and you can see three countries at once. Argentina is under your feet, Brazil is across the Iguazú river, and Paraguay is across the Paraná.',
    'Each country put up its own marker on its own bank, painted in the colours of its flag.'],
    'All three painted markers from one spot.'],
  ['itaipu', 'igu', 'Itaipú Dam', -25.40778, -54.59, 'dam', 4000, [
    'Brazil and Paraguay share this dam. Only the Three Gorges Dam in China makes more electricity.',
    'The dam is nearly 8 km long. Its name comes from an island that used to be here, called the sounding stone in Guaraní.'],
    'The row of giant white pipes. Each is wide enough to drive a bus through.'],
  ['guira', 'igu', 'Güirá Oga', -25.62611, -54.54889, 'toucan', 600, [
    'The name means house of the birds in Guaraní. This refuge treats injured and trafficked wild animals, and releases the ones that can go home.',
    'Animals that are nearly ready for release are kept out of sight so they do not get used to people.'],
    'Toucans and howler monkeys. You will hear the monkeys first.'],
  ['igr', 'igu', 'Iguazú Airport', -25.73611, -54.47361, 'plane', 1800, [
    'Look at the soil as you land. It is red because the ground here is old lava, and the iron in it has rusted.',
    'That same lava is why the falls exist. About 130 million years ago it cooled in hard, flat layers, and the river has been breaking steps out of it ever since.'],
    'A column of mist above the trees. On a clear day it gives the falls away from the air.'],

  // Buenos Aires
  ['obelisco', 'bue', 'Obelisco', -34.60361, -58.38167, 'obelisk', 300, [
    'It went up in 1936 in just 31 days, to mark 400 years since the city was first founded.',
    'It is 67.5 metres tall and hollow. Inside, a 206-step ladder climbs to a tiny room with four windows.',
    'The avenue around it, 9 de Julio, is one of the widest in the world. Crossing it on foot usually takes two green lights.'],
    'The four tiny windows at the very top.'],
  ['rosada', 'bue', 'Casa Rosada', -34.60806, -58.37028, 'palace', 220, [
    "This is the president's office. One story says the pink was made by mixing the red and white of two rival parties. Another says the old paint contained ox blood.",
    'Eva Perón spoke to huge crowds from the balcony facing the square.'],
    'The two sides of the building do not match. It began as two separate buildings.'],
  ['mayo', 'bue', 'Plaza de Mayo', -34.60833, -58.37194, 'monument', 160, [
    "Argentina's road to independence started in this square in May 1810, which is how it got its name.",
    'Since 1977 the Mothers of the Plaza de Mayo have marched here on Thursdays for children who disappeared under the dictatorship. The white headscarves painted on the ground are theirs.'],
    'The painted white headscarves circling the small pyramid.'],
  ['colon', 'bue', 'Teatro Colón', -34.60108, -58.38308, 'theatre', 200, [
    'Opera singers rank its acoustics among the best in the world. The hall is so clear that the audience hears mistakes too.',
    'It took almost 20 years and three architects to finish, and opened in 1908.'],
    'The dome. From the inside it can hide musicians who play unseen.'],
  ['recoleta', 'bue', 'Recoleta Cemetery', -34.58806, -58.39306, 'vaults', 280, [
    'It is laid out like a little city, with streets, corners and almost 4,700 family vaults built like tiny mansions.',
    'Eva Perón is here, under her family name, Duarte. Hers is a modest black tomb that is easy to walk past.'],
    'A cat asleep on a tomb. A few still live here.'],
  ['caminito', 'bue', 'Caminito', -34.6393, -58.3628, 'houses', 260, [
    'Port workers in La Boca patched their tin houses with whatever paint was left over from the ships. That is where the crazy colours come from.',
    'The painter Benito Quinquela Martín grew up here and turned an abandoned rail siding into this open-air museum. It is named after a 1926 tango.'],
    'A house painted in more than five colours.'],
  ['bombonera', 'bue', 'La Bombonera', -34.63565, -58.36465, 'boca', 320, [
    'The name means chocolate box. The site was so narrow that one side had to be built flat and steep, like the lid of a box.',
    'Boca Juniors could not agree on colours, so they chose the flag of the next ship into port. It was Swedish: blue and yellow.',
    'When the crowd jumps, the stands move. Fans say it does not shake, it beats.'],
    'The one flat side of the stadium.'],
  ['floralis', 'bue', 'Floralis Genérica', -34.58167, -58.39389, 'park', 260, [
    'This metal flower was designed to open its petals in the morning and close them at night, like a real one.',
    'It is about 23 metres tall and weighs 18 tonnes. The architect Eduardo Catalano gave it to the city in 2002.'],
    'Yourself, upside down, in a polished petal.'],
  ['mujer', 'bue', 'Puente de la Mujer', -34.60794, -58.36491, 'bridge', 260, [
    'The whole middle section swings 90 degrees to let boats through. Its architect, Santiago Calatrava, was thinking of a couple dancing tango.',
    'Nearly all the streets in this neighbourhood, Puerto Madero, are named after women.'],
    'The leaning mast. That is the tango dancer.'],
  ['sarmiento', 'bue', 'Frigate Sarmiento', -34.60895, -58.36564, 'ship', 160, [
    'This ship trained navy cadets on voyages around the world. It is thought to be the last intact cruising training ship of the 1890s.',
    'It has both sails and steam engines, because in the 1890s nobody fully trusted the engines yet.'],
    "The figure carved on the ship's bow."],
  ['barolo', 'bue', 'Palacio Barolo', -34.60956, -58.38586, 'barolo', 180, [
    "The whole building is based on Dante's Divine Comedy. The basement and ground floor are hell, the middle floors are purgatory, and the top is heaven.",
    'It is crowned by a real lighthouse. Its twin, Palacio Salvo, stands across the river in Montevideo.'],
    'The glass lighthouse at the very top.'],
  ['ateneo', 'bue', 'El Ateneo Grand Splendid', -34.59611, -58.39417, 'books', 150, [
    'A 1919 theatre that became a bookshop without losing its balconies, painted ceiling or red stage curtains. The café is on the stage.',
    "National Geographic named it the world's most beautiful bookstore in 2019."],
    'The painted ceiling. Find a seat in a theatre box and read there.'],
  ['catedral', 'bue', 'Metropolitan Cathedral', -34.60741, -58.37328, 'temple', 140, [
    'It looks like a Greek temple. The twelve columns stand for the twelve apostles.',
    'General San Martín, who freed Argentina, Chile and Peru from Spain, is buried inside behind an honour guard.',
    'Pope Francis was archbishop here before he moved to Rome, and he used to take the subway to work.'],
    'The flame on the front wall that never goes out.'],
  ['planetario', 'bue', 'Planetarium', -34.56972, -58.41167, 'planet', 260, [
    'Opened in the 1960s, it still looks like it just landed.',
    'Real meteorites sit outside the entrance. They come from Campo del Cielo in northern Argentina, where a shower of iron fell about 4,000 years ago.'],
    'A meteorite. Go ahead and touch something about as old as the Earth itself.'],
  ['kavanagh', 'bue', 'Kavanagh Building', -34.59542, -58.37467, 'kavanagh', 180, [
    'When it opened in 1936, this was the tallest building in Latin America and the tallest concrete one in the world.',
    "City legend says Corina Kavanagh built it out of revenge, to block a rich family's view of their own church."],
    'The church hidden behind it.'],
  ['tortoni', 'bue', 'Café Tortoni', -34.60879, -58.37831, 'cafe', 120, [
    "Open since 1858, it is the oldest café in the country. Tango star Carlos Gardel had a regular table, and so did the writer Jorge Luis Borges."],
    'The stained-glass ceiling.'],
  ['congreso', 'bue', 'National Congress', -34.60965, -58.39258, 'congress', 220, [
    "Every road in Argentina is measured from the square in front. Look for the stone marked kilometre zero.",
    'The great green dome is copper. It was the colour of a new coin once, and the weather did the rest.'],
    'The kilometre zero stone.'],
  ['telmo', 'bue', 'San Telmo Market', -34.61953, -58.37283, 'market', 180, [
    'The iron-and-glass hall opened in 1897 to feed the waves of immigrants arriving by ship.',
    'On Sundays the street outside fills with antique stalls, puppets and people dancing tango.'],
    'A soda siphon in a colour you have never seen.'],
  ['aguas', 'bue', 'Palace of Running Water', -34.60056, -58.395, 'aguas', 160, [
    'It looks like a royal palace and is really a disguise. Behind the walls were twelve giant tanks that held 72 million litres of drinking water.',
    'About 300,000 glazed bricks and tiles were shipped from Europe to cover it. Inside is a small museum of antique toilets.'],
    'The shields of the Argentine provinces, all in shiny ceramic.'],
  ['torre', 'bue', 'Torre Monumental', -34.5923, -58.3737, 'clock', 180, [
    'The British community gave this clock tower to the city for its 1910 centenary. People called it the Tower of the English.',
    'The name was dropped after the 1982 war over the islands that Argentines call the Malvinas and the British call the Falklands.'],
    'Thistles, roses, dragons and shamrocks carved in the stone.'],
  ['japones', 'bue', 'Japanese Garden', -34.57533, -58.40939, 'garden', 240, [
    'One of the largest Japanese gardens outside Japan, built by the Japanese community for an imperial visit in 1967.',
    'Custom says the curved red bridge leads to paradise, and it is meant to be a little hard to cross.'],
    'The biggest koi in the pond.'],
  ['reserva', 'bue', 'Costanera Sur Reserve', -34.60389, -58.3525, 'flamingo', 900, [
    'This nature reserve was an accident. The city dumped rubble here from houses knocked down for motorways. Then seeds blew in, birds followed, and nature kept it.',
    'More than 300 kinds of bird have been seen here, ten minutes from the skyscrapers.'],
    'Bricks and bathroom tiles worn smooth on the riverbank.'],
  ['monumental', 'bue', 'El Monumental', -34.54528, -58.44972, 'river', 400, [
    'This is the home of River Plate and the biggest stadium in South America, with room for about 85,000 people.',
    "Argentina won its first World Cup here in 1978. River's great rivals, Boca, play on the other side of the city."],
    'The red sash of River Plate, on almost everyone nearby.'],
  ['aep', 'bue', 'Aeroparque Airport', -34.55889, -58.41639, 'plane', 1100, [
    'The wide brown water beside the runway is a river, not the sea. The Río de la Plata is so broad that you cannot see Uruguay on the other side.',
    'The airport is named after Jorge Newbery: pilot, boxer, engineer and balloonist. In 1909 he floated from Buenos Aires all the way to Brazil.'],
    'People fishing from the wall across the road, right under the planes.'],
  ['eze', 'bue', 'Ezeiza Airport', -34.82222, -58.53583, 'plane', 2500, [
    'Outside the window is the start of the Pampas, some of the flattest and richest farmland on Earth. The soil is so deep that you can dig for metres without meeting a stone.'],
    'An ombú, the umbrella-shaped giant of the Pampas. It looks like a tree, but is closer to a huge herb.'],

  // Colonia
  ['suspiros', 'col', 'Street of Sighs', -34.47292, -57.85117, 'houses', 90, [
    'The street has sloped down to the river like this since the 1700s. The gutter runs down the middle, which is the Portuguese way of building a street.',
    'No one agrees on who did the sighing. The stories include sailors, sweethearts and condemned prisoners.'],
    'An old car with a garden growing in it.'],
  ['faro', 'col', 'Colonia Lighthouse', -34.47286, -57.85233, 'lighthouse', 120, [
    'The lighthouse grows out of the ruins of a convent that burned down in 1704.',
    'On a clear evening you can see the towers of Buenos Aires, about 50 km away over the river.'],
    'The base is square and the top is round.'],
  ['porton', 'col', 'Portón de Campo', -34.47267, -57.85042, 'gate', 90, [
    'This is the old town gate, with its drawbridge. Portugal founded Colonia in 1680 right across from Spanish Buenos Aires, and smuggling became the local trade.',
    'The town changed hands between Portugal and Spain again and again for a century.'],
    'The chains of the wooden drawbridge.'],

  // El Chaltén
  ['chalten', 'cht', 'El Chaltén', -49.33141, -72.88613, 'village', 1200, [
    'This is one of the youngest towns in Argentina. It was founded in 1985, mostly to settle who owned the valley during a border dispute with Chile.',
    "It is now Argentina's national trekking capital. Trails start at the end of the main street."],
    'Condors. The cliffs above town are a favourite spot.'],
  ['fitz', 'cht', 'Mount Fitz Roy', -49.27128, -73.04322, 'fitz', 2500, [
    'The Tehuelche people called it Chaltén, the smoking mountain, because a cloud so often streams from the top. Early visitors took it for a volcano.',
    "It is only about 3,400 metres high, less than half of Everest, but far fewer people have stood on top. The first were two French climbers in 1952.",
    'The jagged skyline on the Patagonia clothing label is this one.'],
    'The peak turning pink or orange. You have about ten minutes at sunrise.'],
  ['ctorre', 'cht', 'Cerro Torre', -49.2906, -73.09901, 'cerrotorre', 2500, [
    'It is a granite needle 3,128 metres high, often topped with a giant mushroom of frost built by the wind.',
    'Climbers still argue about whether the first claimed ascent, in 1959, really happened.'],
    'The ice mushroom, if the clouds let you.'],
  ['capri', 'cht', 'Laguna Capri', -49.3049, -72.936, 'lagoon', 500, [
    'On a still morning the whole of Fitz Roy stands upside down in this lake.',
    'The twisted trees around you are lenga and ñire, southern beeches. Their nearest relatives grow in New Zealand and Australia, from the time when these lands were joined.'],
    'Old man’s beard, a pale green lichen on the branches. It only grows where the air is clean.'],
  ['tres', 'cht', 'Laguna de los Tres', -49.2806, -73.0247, 'lagoon', 500, [
    'The last kilometre of the trail climbs about 400 metres. Everyone is out of breath, and everyone says it was worth it.',
    'Several peaks beside Fitz Roy are named after French airmail pilots who flew Patagonia in the 1920s and 30s. One is Saint-Exupéry, who went on to write The Little Prince.'],
    'A second lake, Sucia, hidden far below on the left.', 1],
  ['laguna', 'cht', 'Laguna Torre', -49.325, -73.00043, 'iceberg', 600, [
    'The icebergs in this lake broke off the glacier at the far end. The grey colour is rock that the ice has ground to flour.'],
    'A chunk of clear blue ice on the shore. Clear means very old and very squeezed.'],
  ['chorrillo', 'cht', 'Chorrillo del Salto', -49.3009, -72.8985, 'smallfall', 400, [
    'This 20-metre waterfall is tucked into sheltered forest, which makes it the best walk when the wind is wild.',
    'Magellanic woodpeckers live here. They are among the largest woodpeckers in the world, and the males have a bright red head.'],
    'A loud double knock on a tree trunk. Follow the sound slowly.', 1],
  ['leona', 'cht', 'La Leona roadhouse', -49.8092, -72.0528, 'lodge', 1500, [
    'This roadhouse has fed travellers since the 1890s. The story goes that Butch Cassidy and the Sundance Kid hid here after robbing a bank in Río Gallegos in 1905.',
    'The river beside it is called the Lioness, after a puma that attacked the explorer Francisco Moreno here in 1877. He lived, and later gave his name to the glacier.'],
    'The hook-and-ring game by the bar. It is harder than it looks.'],
  ['viedma', 'cht', 'Lake Viedma', -49.58333, -72.5, 'lake', 9000, [
    'Its milky turquoise comes from rock flour, dust so fine that it never sinks and only bounces back blue-green light.',
    'At the far end a glacier flows straight into the lake from the Southern Patagonian Ice Field, the biggest sheet of ice in the southern half of the world outside Antarctica.'],
    'Guanacos along the fence. One always stands guard while the others eat.'],

  // El Calafate
  // pinned near the ice front that the walkways face, not the middle of the glacier
  ['moreno', 'cal', 'Perito Moreno Glacier', -50.4765, -73.049, 'glacier', 6000, [
    'This river of ice is 30 km long and slides forward by as much as two metres a day. That is why you hear it crack like thunder.',
    'Every few years the ice has reached the shore in front of you and dammed the lake. The water rises behind it, tunnels through, and the ice bridge collapses.',
    'For decades it held steady while its neighbours shrank. Since around 2019 it has been losing ground too.',
    'Old ice looks blue because the air has been squeezed out. It soaks up red light and lets the blue through.'],
    'Sound is slower than light. If you hear the crack, the ice has already fallen, so watch the wall and not the splash.', 1],
  ['calafate', 'cal', 'El Calafate', -50.33778, -72.26, 'berry', 2500, [
    'The town is named after a prickly bush with dark blue berries. Anyone who eats a calafate berry is sure to come back to Patagonia.',
    'In Tehuelche legend the bush was once a girl named Calafate, hidden from the boy she loved inside the thorns.'],
    'A purple tongue. Proof that someone has been eating berries.'],
  ['argentino', 'cal', 'Lake Argentino', -50.21667, -72.41667, 'lake', 7000, [
    'This is the largest freshwater lake in Argentina. Near the Upsala Glacier it is 719 metres deep, so its floor lies far below the level of the sea.',
    'Every drop of it is on its way from the Andes to the Atlantic, down the Santa Cruz river. Charles Darwin tried to row up that river in 1834 and turned back just short of here.'],
    'Icebergs drifting in front of the town after a windy day.'],
  ['upsala', 'cal', 'Upsala Glacier', -49.88694, -73.2725, 'iceberg', 9000, [
    'It is named after a university in Sweden that paid for the first studies of the ice here.',
    'It has been one of the faster-shrinking glaciers in the region, and it fills its arm of the lake with icebergs as big as buildings.'],
    'The striped icebergs. Dark bands are old layers of rock dust.'],
  ['glaciarium', 'cal', 'Glaciarium', -50.33663, -72.33982, 'icemuseum', 400, [
    'This museum is about ice and nothing else. It explains how snow turns into a glacier, and the building is shaped like one.'],
    'The answer to this: how many years does snow need to become blue ice?'],
  ['nimez', 'cal', 'Laguna Nimez Reserve', -50.3251, -72.264, 'flamingo', 600, [
    'Chilean flamingos live here, at the edge of town and within sight of the ice. They turn pink from the tiny creatures they eat.',
    'More than 80 kinds of bird use this small wetland.'],
    'A flamingo stirring the mud with its feet. It is making soup.', 1],

  // Torres del Paine
  ['natales', 'tdp', 'Puerto Natales', -51.73333, -72.51667, 'village', 2000, [
    'The fjord in front is called Last Hope Sound. In 1557 a Spanish captain, Juan Ladrillero, named it as his last hope of finding the Strait of Magellan. It was a dead end.',
    'The ruined wooden pier is the most photographed thing in town. The cormorants standing on it have been there longer than the photographers.'],
    'Black-necked swans on the water by the road.'],
  ['milodon', 'tdp', 'Milodón Cave', -51.5656, -72.6197, 'sloth', 700, [
    'In 1895 a settler found a piece of hairy hide in this cave. It was so fresh that expeditions set off to catch the animal alive.',
    'It belonged to a mylodon, a ground sloth as long as a small car, gone for more than 10,000 years. The cold, dry cave had kept its skin.',
    "A scrap of this skin in his grandmother's cabinet sent the writer Bruce Chatwin to Patagonia."],
    'The life-size mylodon at the entrance. Stand next to it and compare.'],
  ['torres', 'tdp', 'The Towers', -50.946, -72.985, 'torres', 3000, [
    'The three towers began as magma that cooled underground about 12 million years ago. Glaciers then carved away everything around them.',
    'Paine is said to come from a Tehuelche word for blue, the colour of these lakes and ice.',
    'The central tower was first climbed in 1963 by the British climbers Chris Bonington and Don Whillans, in a race with an Italian team.'],
    'All three at once. Clouds usually keep one for themselves.'],
  ['cuernos', 'tdp', 'Los Cuernos', -51.00243, -73.01191, 'cuernos', 2500, [
    'The horns are two-coloured like a cake. The dark tops are ancient sea floor, and the pale middle is granite that pushed up underneath.',
    'So the seabed is now at the top of a mountain, and the younger rock is below the older rock.'],
    'The line where pale rock meets dark. It is almost ruler-straight.'],
  ['painegrande', 'tdp', 'Cerro Paine Grande', -50.99511, -73.08665, 'snowpeak', 2500, [
    'This is the highest mountain in the park, at almost 2,900 metres. Wind plasters its summit with mushrooms of ice.'],
    'A lens-shaped cloud parked over the summit. That means strong wind up high.'],
  ['salto', 'tdp', 'Salto Grande', -51.0675, -73.00778, 'smallfall', 700, [
    'All the water of Lake Nordenskjöld squeezes through this gap on its way down to Lake Pehoé.',
    'Hold on to hats, phones and small children. Gusts in this park have been strong enough to knock adults over.'],
    'Rainbows in the spray on the downwind side.'],
  ['pehoe', 'tdp', 'Lake Pehoé', -51.1, -73.06667, 'lake', 2500, [
    'The name is said to mean hidden in Tehuelche. Its colour changes through the day as the light moves across the rock dust in the water.'],
    'The little red-roofed hotel on its own island.'],
  ['grey', 'tdp', 'Grey Glacier', -50.95, -73.25, 'iceberg', 8000, [
    'The glacier is about 6 km wide before it splits in two at the lake. Icebergs sail all the way across and beach at this end.',
    'A very large piece broke away in November 2017.'],
    'A blue iceberg you could walk to. It has drifted about 15 km to reach the beach.'],
  ['sarm', 'tdp', 'Lake Sarmiento', -51.05, -72.75, 'lake', 4000, [
    'The white crust around the shore is made of thrombolites, mounds built by microbes. Their kind was building like this long before there were animals.',
    'This is puma country. The park is one of the best places in the world to see one in the wild.'],
    'Guanacos all staring the same way. They may be watching a puma.'],
  ['amarga', 'tdp', 'Laguna Amarga', -50.97556, -72.74944, 'guanaco', 1500, [
    'The name means bitter lagoon. The water is so salty that fish cannot live in it, and flamingos do not mind.',
    'Guanacos are the wild relatives of llamas. They warn each other with a sound between a laugh and a sneeze, and they do spit.'],
    'A baby guanaco, called a chulengo. They are born in early summer, so now.'],
  ['castillo', 'tdp', 'Cerro Castillo border', -51.2562, -72.3447, 'border', 2500, [
    'You change countries here. Chile is strict about food: fresh fruit, vegetables, seeds, honey, meat and dairy are not allowed in, so finish the apples first and declare anything you are unsure of.',
    'The village began as the headquarters of a giant sheep ranch. There are still far more sheep than people.'],
    'The flag changing, and the mountains not noticing.'],

  // Punta Arenas
  ['plaza', 'puq', 'Plaza Muñoz Gamero', -53.16298, -70.90792, 'monument', 200, [
    'Magellan stands on top, but the shiny foot belongs to the figure sitting below. Rub or kiss the toe and you will come back to Punta Arenas.',
    'Before the Panama Canal opened in 1914, ships between the Atlantic and Pacific came past here. The mansions around you were paid for by shipping and sheep.'],
    'The golden toe.'],
  ['braun', 'puq', 'Sara Braun Palace', -53.16185, -70.90806, 'palace2', 130, [
    'Sara Braun arrived from Latvia as a child and ended up running one of the biggest sheep companies in Patagonia. Almost everything in her house came from Europe by ship.',
    'Ernest Shackleton was in this city in 1916, organising the rescue of his men from Antarctica. The Chilean tug Yelcho sailed from here and brought back all 22.'],
    'The glass winter garden at the side.'],
  ['cementerio', 'puq', 'Cemetery of Punta Arenas', -53.15278, -70.8975, 'cypress', 350, [
    'Hundreds of cypress trees are clipped into giant green gumdrops.',
    'Sara Braun paid for the grand entrance. The legend says she had one condition: after her own coffin went through, the main door would never open again.'],
    'The main door. Is it open?'],
  ['nao', 'puq', 'Nao Victoria Museum', -53.10768, -70.87983, 'ship', 300, [
    'You can climb aboard a full-size copy of the Victoria, the first ship to sail around the world. It left Spain with four others in 1519. It came home alone in 1522 with 18 men.',
    'Next to it are copies of the Beagle, which carried Darwin, and the tiny lifeboat Shackleton sailed across the worst ocean on Earth.'],
    "The captain's cabin. Try to imagine three years."],
  ['magdalena', 'puq', 'Magdalena Island', -52.91944, -70.57806, 'penguin', 2500, [
    'Magellanic penguins nest here by the tens of thousands. They come back each year to the same burrow and usually the same partner, and they find each other by voice.',
    'They bray like donkeys, which is how penguins like these got the nickname jackass.',
    'Penguins have right of way. If one is waiting to cross the path, stop and let it pass.'],
    'Grey, fluffy chicks at the mouth of a burrow. In late December there should be many.'],
  ['marta', 'puq', 'Marta Island', -52.847, -70.577, 'sealion', 2500, [
    'Nobody lands here, so it belongs to about a thousand sea lions and a great many cormorants. The boat drifts in close, and you will smell it first.',
    'A male sea lion can weigh 300 kg. He spends the summer guarding his patch of beach and hardly eats.'],
    'The male with the biggest mane. This animal is how sea lions got the name.', 1],
  ['strait', 'puq', 'Strait of Magellan', -53.168, -70.895, 'lake', 900, [
    'Magellan found this passage in 1520. At night his crew saw fires all along the southern shore, so the land across the water is still called Tierra del Fuego, land of fire.',
    'The strait is about 570 km long, full of dead ends, tides and sudden wind. Magellan took more than a month to get through.'],
    'Small black-and-white dolphins riding the waves near the pier.', 1],
  ['magres', 'puq', 'Magallanes Reserve', -53.1461, -71.0032, 'forest', 2500, [
    'The forest was protected in 1932 to keep the city’s drinking water clean.',
    'Trees near the top grow sideways. The wind has combed them that way all their lives.'],
    'A flag tree, with all its branches on one side.'],
  ['bulnes', 'puq', 'Fort Bulnes', -53.63, -70.91833, 'fort', 900, [
    'Chile built this fort in 1843 to claim the strait before anyone else did. Settlers lasted about five years in the wind and cold, then moved north and started Punta Arenas.'],
    'The cannons. They point at the sea lane.'],

  // Santiago
  ['moneda', 'scl', 'La Moneda Palace', -33.44302, -70.65387, 'palace3', 260, [
    'The name means the coin. It was built as the royal mint, and presidents moved in later.',
    'It was bombed in the coup of 11 September 1973, and later restored. The changing of the guard takes place every other morning.'],
    'The side door at Morandé 80, the one presidents used to slip in and out.'],
  ['armas', 'scl', 'Plaza de Armas', -33.43791, -70.65036, 'monument', 180, [
    'Santiago was planned around this square in 1541, and distances in Chile are still measured from here.',
    'Chess players have had the same corner for generations, and they will happily beat visitors.'],
    'The mirrored office tower that reflects the old cathedral.'],
  ['catscl', 'scl', 'Santiago Cathedral', -33.43766, -70.65181, 'church', 120, [
    'This is at least the fifth church on the spot. Fire and earthquakes took the others.'],
    'The thick walls. They are built by people who expected the next earthquake.'],
  ['cristobal', 'scl', 'San Cristóbal Hill', -33.42034, -70.6299, 'hill', 800, [
    'The hill rises about 300 metres above the city. You can ride up in a wooden funicular that has run since 1925.',
    'Its Mapuche name is Tupahue. A white statue of the Virgin, 14 metres tall, stands at the top.'],
    'The snow line of the Andes, best after rain has washed the air.'],
  ['lucia', 'scl', 'Santa Lucía Hill', -33.44, -70.644, 'hill2', 250, [
    'Pedro de Valdivia founded Santiago at the foot of this hill in 1541. The Mapuche called it Huelén.',
    'It is the stump of an old volcano. Charles Darwin climbed it during his voyage on the Beagle and liked the view.'],
    'The castle terrace at the top.'],
  ['costanera', 'scl', 'Gran Torre Costanera', -33.41694, -70.60667, 'skyscraper', 350, [
    'At 300 metres and 62 floors, this is the tallest building in South America.',
    'It was built for one of the most earthquake-prone countries on Earth. It is designed to bend and not to break.'],
    'The whole valley from the 61st and 62nd floors, with the Andes on one side.'],
  ['chascona', 'scl', 'La Chascona', -33.43111, -70.63444, 'bluehouse', 140, [
    'The poet Pablo Neruda built this house for Matilde Urrutia and named it after her tangled red hair.',
    'He loved the sea, so the dining room is narrow and low like a ship’s cabin. There is a secret door behind a cupboard.'],
    'The portrait of Matilde with two faces. Neruda’s profile is hidden in her hair.'],
  ['mercado', 'scl', 'Central Market', -33.43368, -70.65103, 'market', 150, [
    'The iron roof was made in Glasgow, Scotland, and shipped here in pieces. The market opened in 1872.'],
    'The small domed tower in the middle of the roof.'],
  ['mapocho', 'scl', 'Mapocho Station', -33.43217, -70.6546, 'station', 200, [
    'Trains to Valparaíso once left from under this huge steel roof. Since 1994 it has been a place for concerts, book fairs and festivals.'],
    'The stained glass under the great arch.'],
  ['precol', 'scl', 'Pre-Columbian Art Museum', -33.43891, -70.65217, 'temple', 120, [
    'The Chinchorro mummies here are older than those of Egypt. People on the northern coast of Chile were making them about 7,000 years ago.'],
    'The tall wooden Mapuche figures downstairs.'],
  ['plomo', 'scl', 'Cerro El Plomo', -33.23278, -70.21222, 'snowpeak', 4000, [
    'The white summit on the skyline is 5,424 metres high. The Incas climbed it about 500 years ago and left offerings near the top, without boots, oxygen or rope.'],
    'The snowy summit from the city. It is the tallest one you can see from downtown.'],

  // The rest of the continent
  ['aconcagua', null, 'Aconcagua', -32.65306, -70.01167, 'snowpeak', 20000, [
    'At 6,961 metres, this is the highest mountain on Earth outside Asia.',
    'On flights into Santiago it is often out of the window, standing well above everything around it.'],
    'The biggest white wall on the skyline, north-east of Santiago.'],
  ['ushuaia', null, 'Ushuaia', -54.80722, -68.30806, 'lighthouse', 20000, [
    'Argentina calls this the southernmost city in the world. Antarctica is about 1,000 km away.',
    'Its first big building was a prison, and the prisoners had to build it themselves.'],
    'The red-and-white lighthouse on its own rock in the Beagle Channel.'],
  ['machu', null, 'Machu Picchu', -13.16333, -72.54556, 'ruins', 20000, [
    'The Incas built it around 1450 on a ridge 2,430 metres up, with stones cut so precisely that they needed no mortar.',
    'The Spanish never found it.'], 'Llamas mowing the terraces.'],
  ['redeemer', null, 'Christ the Redeemer', -22.95194, -43.21056, 'sugarloaf', 20000, [
    'The statue is 30 metres tall, with arms that reach 28 metres. It is hit by lightning several times a year.'], 'Sugarloaf Mountain across the bay.'],
  ['uyuni', null, 'Salar de Uyuni', -20.13378, -67.48913, 'salt', 40000, [
    'This is the largest salt flat in the world, at more than 10,000 square km. After rain it turns into a mirror so level that satellites use it to check their instruments.'], 'The sky, underneath your feet.'],
  ['angel', null, 'Angel Falls', 5.9675, -62.53556, 'angelfalls', 20000, [
    'This is the tallest waterfall on Earth, at 979 metres. Much of the water turns to mist before it lands.',
    'It is named after Jimmie Angel, a pilot who landed his plane on top in 1937 and had to walk home.'], 'The flat-topped mountains called tepuis.'],
  ['galapagos', null, 'Galápagos Islands', -0.5, -90.5, 'tortoise', 60000, [
    'Darwin spent five weeks here in 1835, and the birds he collected helped him work out evolution.',
    'It has the only penguins that live as far north as the equator.'], 'Iguanas that swim.'],
  ['atacama', null, 'Atacama Desert', -22.9112, -68.32303, 'dune', 40000, [
    'This is the driest desert outside the polar regions. NASA tests its Mars rovers here because it is the closest match.'], 'More stars than you have ever seen.'],
  ['titicaca', null, 'Lake Titicaca', -15.825, -69.325, 'reedboat', 40000, [
    'At 3,812 metres up, this is the highest lake with big ships on it. The Uros people live on floating islands that they weave from reeds.'], 'A boat made of grass.'],
  ['nazca', null, 'Nazca Lines', -14.6975, -75.135, 'nazca', 20000, [
    'Giant drawings were scraped into the desert floor up to 2,000 years ago, including a hummingbird almost 100 metres long. They survive because it hardly ever rains.'], 'The figure nicknamed the astronaut.'],
  ['chimborazo', null, 'Chimborazo', -1.46917, -78.8175, 'snowpeak', 20000, [
    'The Earth bulges at the equator, so the top of this volcano is the point on land farthest from the centre of the planet. It beats Everest by about two kilometres.'], 'Vicuñas on the slopes.'],
  ['waters', null, 'Meeting of Waters', -3.13667, -59.90472, 'tworivers', 20000, [
    'The dark Rio Negro and the sandy Solimões run side by side for about 6 km without mixing. They differ in speed, temperature and weight.'], 'Pink river dolphins.'],
  ['cartagena', null, 'Cartagena', 10.4, -75.5, 'fort', 20000, [
    'The old town is wrapped in about 11 km of stone walls, built to keep out pirates. Francis Drake had already sacked the city in 1586.'], 'Balconies drowning in flowers.']
];

export const PLACES = P.map(a => ({ id: a[0], stop: a[1], name: a[2], lat: a[3], lon: a[4], model: a[5], r: a[6], facts: a[7], look: a[8], approx: !!a[9] }));

// Told while you are moving and nothing is close by. Keyed by the nearest stop.
export const ROAD = {
  igu: ['Morpho butterflies here are the size of your hand. The flashing blue is not a pigment. It is the shape of the scales bending the light.',
    'Yerba mate, the tea you see everyone carrying, is the leaf of a holly tree that grows in this red soil.',
    'Iguazú became a national park in 1934. Back then the trip from Buenos Aires took days by river steamer.'],
  bue: ['People from Buenos Aires are called porteños, people of the port.',
    'Buenos Aires has one of the highest numbers of bookshops per person of any city in the world.',
    'The city buses are called colectivos. They began in 1928, when taxi drivers short of passengers started sharing fares.',
    'Dinner before nine is considered early here. A restaurant that is empty at eight is not a bad sign.'],
  col: ['Uruguay has more than three cows for every person.', 'You have crossed the Río de la Plata, about 220 km wide where it meets the Atlantic.'],
  cht: ['This is Route 40, which runs the length of Argentina for about 5,000 km, from near the Strait of Magellan to the Bolivian border.',
    'Patagonia lives in the shadow of the Andes. The mountains catch the rain from the Pacific, so one side is ice and forest and this side is dry.',
    'The ostrich-like bird by the road is a choique, or Darwin’s rhea. The fathers raise the chicks, sometimes thirty at a time.'],
  cal: ['The steady wind comes from the Pacific with almost no land in its way at this latitude. Sailors called these winds the roaring forties and the furious fifties.',
    'An Andean condor can glide for hours without one flap. One tracked bird covered 170 km that way.',
    'At this time of year it is still light after 10 at night.'],
  tdp: ['The weather can change four times in an hour here. Locals say: if you do not like it, wait five minutes.',
    'Foxes, skunks and huemul deer live in the park. The huemul is rare, and it is on Chile’s coat of arms.',
    'Every fence you pass belongs to an estancia, a sheep ranch. Some are bigger than whole cities.'],
  puq: ['You are closer to Antarctica than to the north of Chile.',
    'In the windiest months the city strings ropes between buildings downtown, so that people have something to hold on to.'],
  scl: ['Chile is about 4,300 km long and on average only 180 km wide.',
    'In Chile, small earthquakes are so common that people often just look up, wait, and go on talking.',
    'The Andes are still growing, pushed up by the sea floor sliding under the coast at several centimetres a year.'],
  air: ['You are moving at airliner speed. If you are by a window, look for the shadow of the plane with a small rainbow ring around it. It is called a glory.',
    'The Andes below are the longest mountain range on land, about 7,000 km from end to end.',
    'In Patagonia, the green and white threads far below are rivers made of melted glacier.']
};
