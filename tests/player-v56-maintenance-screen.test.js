import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("maintenance screen renders the approved official artwork without fake progress", () => {
  const component = fs.readFileSync(new URL("../src/player/MaintenanceScreen.jsx", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../src/player/maintenance-screen.css", import.meta.url), "utf8");
  assert.match(component, /src=\{maintenanceArtwork\}/);
  assert.match(component, /MODO DE MANUTENÇÃO/);
  assert.match(component, /Estamos aplicando ajustes e preparando sua experiência\./);
  assert.match(component, /Desenvolvido por Park Solutions/);
  assert.match(component, /maintenance-screen--\$\{orientation\}/);
  assert.doesNotMatch(component, /percent|percentage|%/i);
  assert.match(css, /@keyframes maintenance-progress-fill/);
  assert.match(css, /@keyframes maintenance-ring-rotation/);
  assert.doesNotMatch(css, /@keyframes maintenance-gear/);
  assert.match(css, /object-fit:\s*cover/);
});

test("Player mounts the component only for the existing maintenance state", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /if \(maintenanceMode\) \{\s*return <MaintenanceScreen orientation=\{getPlayerOrientationClass\(\)\}/);
  assert.match(app, /if \(blackoutMode\)/);
  assert.match(app, /if \(takeoverMessage\)/);
});

test("portrait-mode usa uma composicao 9 por 16 centralizada sem alterar a arte landscape", () => {
  const component = fs.readFileSync(new URL("../src/player/MaintenanceScreen.jsx", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("../src/player/maintenance-screen.css", import.meta.url), "utf8");

  assert.match(component, /maintenance-screen__portrait/);
  assert.match(component, /maintenance-screen__portrait-logo/);
  assert.match(component, /maintenance-screen__portrait-title/);
  assert.match(component, /maintenance-screen__portrait-message/);
  assert.match(component, /maintenance-screen__portrait-credit/);
  assert.match(css, /\.maintenance-screen__portrait\s*\{[^}]*display:none/);
  assert.match(css, /\.maintenance-screen--portrait-mode \.maintenance-screen__portrait\s*\{[^}]*display:flex[^}]*aspect-ratio:9\/16/);
  assert.match(css, /width:min\(100%,56\.25vh\)/);
  assert.match(css, /height:min\(100%,177\.7778vw\)/);
  assert.match(css, /\.maintenance-screen--portrait-mode>\.maintenance-screen__artwork\s*\{[^}]*display:none/);
  assert.match(css, /\.maintenance-screen--portrait-mode>\.maintenance-screen__ring-cleanup[^}]*display:none/);
  assert.match(css, /\.maintenance-screen--portrait-mode>\.maintenance-screen__progress-cleanup[^}]*display:none/);
});

test("portrait-mode reposiciona animacoes existentes sem criar keyframes paralelos", () => {
  const css = fs.readFileSync(new URL("../src/player/maintenance-screen.css", import.meta.url), "utf8");

  assert.match(css, /\.maintenance-screen--portrait-mode \.maintenance-screen__portrait \.maintenance-screen__motion-stage\s*\{/);
  assert.match(css, /\.maintenance-screen--portrait-mode \.maintenance-screen__portrait-progress\s*\{/);
  assert.equal((css.match(/@keyframes maintenance-ring-rotation/g) || []).length, 1);
  assert.equal((css.match(/@keyframes maintenance-progress-fill/g) || []).length, 1);
  assert.doesNotMatch(css, /@keyframes maintenance-portrait/);
});

test("portrait-mode usa o mesmo enquadramento rotacionado das camadas V2 em navegador horizontal", () => {
  const css = fs.readFileSync(new URL("../src/player/maintenance-screen.css", import.meta.url), "utf8");

  assert.match(css, /@media\s*\(orientation:landscape\)\s*\{[^}]*\.maintenance-screen--portrait-mode \.maintenance-screen__portrait\s*\{[^}]*position:absolute[^}]*top:50%[^}]*left:50%[^}]*width:100vh[^}]*height:100vw[^}]*transform:translate\(-50%,-50%\) rotate\(90deg\)[^}]*transform-origin:center center/s);
  assert.doesNotMatch(css, /\.maintenance-screen--natural-mode \.maintenance-screen__portrait[^}]*rotate/);
});
