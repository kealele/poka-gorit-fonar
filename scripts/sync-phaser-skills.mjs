// Копирует официальные скиллы Phaser из установленного пакета (node_modules/phaser/skills)
// в .claude/skills/. Версия скиллов всегда совпадает с установленной версией Phaser.
// Запуск: npm run skills:sync (после обновления phaser в package.json).
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join('node_modules', 'phaser', 'skills');
const dst = join('.claude', 'skills');
if (!existsSync(src)) {
  console.error(`Нет ${src}: сначала npm install`);
  process.exit(1);
}
const version = JSON.parse(readFileSync(join('node_modules', 'phaser', 'package.json'), 'utf8')).version;
const listFile = join(dst, '.phaser-skills.json');
// Удаляем скиллы прошлой синхронизации (свои скиллы проекта не трогаем).
if (existsSync(listFile)) {
  for (const name of JSON.parse(readFileSync(listFile, 'utf8')).skills) rmSync(join(dst, name), { recursive: true, force: true });
}
const skills = readdirSync(src, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
for (const name of skills) cpSync(join(src, name), join(dst, name), { recursive: true });
writeFileSync(listFile, `${JSON.stringify({ phaser: version, skills }, null, 2)}\n`);
console.log(`Phaser ${version}: скопировано ${skills.length} скиллов в ${dst}`);
