import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the branded discipline dashboard", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Centro de Disciplina Comercial \| Jesús Martín<\/title>/i);
  assert.match(html, /Disciplina comercial/);
  assert.match(html, /Registrar actividad/);
  assert.match(html, /11-36587881/);
  assert.doesNotMatch(html, /Starter Project|Your site is taking shape|codex-preview/i);
});

test("uses TOUCHES in Notion and local brand assets", async () => {
  const [page, route, layout] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/activities/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    access(new URL("../public/jesus-martin.jpg", import.meta.url)),
    access(new URL("../public/logo-dark.jpg", import.meta.url)),
    access(new URL("../public/logo-light.jpg", import.meta.url)),
  ]);

  assert.match(layout, /lang="es-AR"/);
  assert.match(page, /Fuente activa · TOUCHES de Notion/);
  assert.match(page, /MODO REAL/);
  assert.match(page, /label: "Trimestre"/);
  assert.match(page, /TOUCHES por TIPO/);
  for (const touchType of ["P-LIST", "WP", "CALL", "1 A 1", "EMAIL", "VISITA", "ACM \/ TASACIÓN", "SEGUIMIENTO", "DOCUMENTO", "OTRO"]) {
    assert.match(page, new RegExp(`key: "${touchType}"`));
  }
  assert.match(route, /2a1716af-c1cf-8046-805b-000b99a670df/);
  assert.match(route, /data_sources\/\$\{TOUCHES_DATA_SOURCE_ID\}\/query/);
  assert.match(route, /touchType/);
  assert.match(route, /api\.notion\.com\/v1\/pages/);
  assert.match(route, /NOTION_API_KEY/);
  assert.doesNotMatch(page, /OneDrive|AppData|codex-clipboard/i);
});
