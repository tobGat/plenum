// Startet Electron für die Entwicklung (npm start) bzw. Hilfsskripte (npm run assets).
// Entfernt ELECTRON_RUN_AS_NODE (von VS Code gesetzt) und lädt das Electron-Programm, falls es fehlt
// (npm 11 führt Installationsskripte standardmäßig nicht aus).
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const pkgDir = path.join(__dirname, '..', 'node_modules', 'electron');
if (!fs.existsSync(path.join(pkgDir, 'path.txt')) || !fs.existsSync(path.join(pkgDir, 'dist'))) {
  console.log('Electron-Programm fehlt – wird geladen …');
  execFileSync(process.execPath, [path.join(pkgDir, 'install.js')], { stdio: 'inherit' });
}
const electron = require('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const args = process.argv.slice(2);
// Windows meldet beim Start manchmal kurz „spawn UNKNOWN“/EBUSY (z. B. wenn der Virenscanner electron.exe gerade prüft
// oder ein Paket gebaut wird) – dann ein paar Mal neu versuchen statt mit einer Fehlermeldung abzubrechen.
function start(attempt) {
  let child, failed = false;
  const retry = (e) => {
    failed = true;
    if (['UNKNOWN', 'EBUSY', 'EPERM', 'EACCES'].includes(e.code) && attempt < 5) { console.log(`Electron ließ sich nicht starten (${e.code}) – neuer Versuch ${attempt + 1} von 5 …`); setTimeout(() => start(attempt + 1), 1500); return; }
    console.error(`Electron konnte nicht gestartet werden (${e.code || e.message}).\nProgramm: ${electron}\nOft hilft: andere Plenum-Fenster schließen, kurz warten und es erneut versuchen – oder den Ordner node_modules\\electron löschen und „npm start“ noch einmal ausführen.`);
    process.exit(1);
  };
  try { child = spawn(electron, args.length ? args : [path.join(__dirname, '..')], { stdio: 'inherit', env }); } catch (e) { retry(e); return; }
  child.on('error', retry);
  child.on('close', (code) => { if (!failed) process.exit(code ?? 0); }); // nach einem Startfehler entscheidet retry
}
start(1);
