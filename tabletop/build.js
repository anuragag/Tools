/* Puts everything into one file:  node build.js  →  index.html */
'use strict';
const fs = require('fs'), path = require('path'), at = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), G = '../tessera/';
const js = [G + 'vendor/three.min.js', G + 'js/engine.js', G + 'js/ai.js', G + 'js/models.js', G + 'js/units.js', G + 'js/scene.js'].map(f => `<script>\n${at(f).replace(/<\/script/gi, '<\\/script')}\n</script>`);
js.push(`<script>\n${['src/shaders.js', 'src/things.js', 'src/main.js'].map(at).join('\n')}\n</script>`);
fs.writeFileSync(path.join(__dirname, 'index.html'), at('src/page.html').replace('<!--SCRIPTS-->', () => js.join('\n'))); console.log('index.html', (fs.statSync(path.join(__dirname, 'index.html')).size / 1024 | 0) + ' KB');
