// Bundled skills must be independently reviewed before being added to this list.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'SKILLs');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'skills.config.json'), 'utf8'));
const entries = fs.readdirSync(root).filter(name => name !== 'skills.config.json');
if (cfg.version !== 2 || Object.keys(cfg.defaults).length || entries.length) {
  throw new Error('The Aster phase-one build accepts no bundled skills. Install local skills from settings instead.');
}
console.log('[Aster] Verified empty built-in skill set.');
