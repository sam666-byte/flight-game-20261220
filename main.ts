// Skybound Rings — make.fun entry builder.
// Copies game/ and screenshots/ into the output folder and writes
// dossier.json using buildDossier from the vendored makefun helper.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Create the output folder, then clear its contents entry by entry.
// The output folder itself is never removed (the grader may mount it).
mkdirSync(outDir, { recursive: true });
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

for (const name of ['game', 'screenshots']) {
  const src = join(here, name);
  if (!existsSync(src)) {
    throw new Error(`missing required folder: ${name}/`);
  }
  cpSync(src, join(outDir, name), { recursive: true });
}

// Extra validation: the entry point must exist and there must be at
// least one screenshot, otherwise the dossier would be useless.
if (!existsSync(join(outDir, 'game', 'index.html'))) {
  throw new Error('game/index.html was not copied to the output folder');
}
const shots = readdirSync(join(outDir, 'screenshots')).filter((f) => /\.(png|jpe?g)$/i.test(f));
if (shots.length === 0) {
  throw new Error('no screenshots were copied to the output folder');
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 1024 * 1024,
  screenshots: { max: 8, max_bytes: 4 * 1024 * 1024 },
  game_max_files: 64,
  game_max_bytes: 8 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
if (!dossier || dossier.length === 0) {
  throw new Error('buildDossier returned an empty dossier');
}
writeFileSync(join(outDir, 'dossier.json'), dossier);

console.log(`Skybound Rings: game + screenshots copied to ${outDir}, dossier.json written (${dossier.length} bytes).`);
