import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadTsModule(relativePath) {
  const fullPath = path.join(frontendRoot, relativePath);
  const source = readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: fullPath,
  }).outputText;

  const module = { exports: {} };
  const fn = vm.runInThisContext(
    `(function (exports, require, module, __filename, __dirname) { ${transpiled}\n})`,
    { filename: fullPath },
  );
  fn(module.exports, () => {
    throw new Error(`Unexpected require in ${relativePath}`);
  }, module, fullPath, path.dirname(fullPath));
  return module.exports;
}

const pdfExport = loadTsModule('src/utils/pdfExport.ts');

test('T097: extractPdfFilename parses RFC 5987 UTF-8 and ASCII headers safely and sanitizes unsafe characters', () => {
  const utf8Header = "attachment; filename=\"GreenTrip_Da_Nang.pdf\"; filename*=UTF-8''GreenTrip_%C4%90%C3%A0_N%E1%BA%B5ng.pdf";
  assert.equal(pdfExport.extractPdfFilename(utf8Header), 'GreenTrip_Đà_Nẵng.pdf');

  const asciiHeader = 'attachment; filename="GreenTrip_Hue_2026.pdf"';
  assert.equal(pdfExport.extractPdfFilename(asciiHeader), 'GreenTrip_Hue_2026.pdf');

  const traversalHeader = 'attachment; filename="../../evil/trip<1>.pdf"';
  const sanitized = pdfExport.extractPdfFilename(traversalHeader);
  assert.ok(!sanitized.includes('/'));
  assert.ok(!sanitized.includes('<'));
  assert.ok(sanitized.endsWith('.pdf'));

  assert.equal(pdfExport.extractPdfFilename(null, 'Đà Nẵng & Huế'), 'GreenTrip_Đà_Nẵng_&_Huế.pdf');
});

test('T097: fetchTripPdfBlob calls /my-trips/{id}/export with bearer token and validates PDF response', async () => {
  const calls = [];
  const pdfPayload = new Blob(['%PDF-1.4\n%%EOF'], { type: 'application/pdf' });
  const result = await pdfExport.fetchTripPdfBlob('trip/123', {
    apiBaseUrl: '/api',
    token: 'jwt-abc',
    fallbackTitle: 'Chuyến đi Huế',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return new Response(pdfPayload, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="GreenTrip_Hue.pdf"',
        },
      });
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/my-trips/trip%2F123/export');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer jwt-abc');
  assert.equal(calls[0].init.headers.Accept, 'application/pdf');
  assert.equal(result.filename, 'GreenTrip_Hue.pdf');
  assert.ok(result.blob.size > 0);
});

test('T097: fetchTripPdfBlob rejects missing auth, HTTP errors, wrong content-type, and empty blobs', async () => {
  await assert.rejects(
    () => pdfExport.fetchTripPdfBlob('trip-1', { apiBaseUrl: '/api', token: null }),
    /đăng nhập/i,
  );

  await assert.rejects(
    () =>
      pdfExport.fetchTripPdfBlob('trip-1', {
        apiBaseUrl: '/api',
        token: 'jwt-abc',
        fetchImpl: async () => new Response(JSON.stringify({ detail: 'Forbidden' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      }),
    /Forbidden/,
  );

  await assert.rejects(
    () =>
      pdfExport.fetchTripPdfBlob('trip-1', {
        apiBaseUrl: '/api',
        token: 'jwt-abc',
        fetchImpl: async () => new Response('<html>error</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      }),
    /PDF hợp lệ/,
  );

  await assert.rejects(
    () =>
      pdfExport.fetchTripPdfBlob('trip-1', {
        apiBaseUrl: '/api',
        token: 'jwt-abc',
        fetchImpl: async () => new Response(new Blob([], { type: 'application/pdf' }), {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
      }),
    /trống/,
  );
});

test('T097: tripService and TripItineraryView wire Xuất PDF cleanly without adding ICS', () => {
  const pdfExportSrc = readFileSync(path.join(frontendRoot, 'src/utils/pdfExport.ts'), 'utf8');
  const tripServiceSrc = readFileSync(path.join(frontendRoot, 'src/services/tripService.ts'), 'utf8');
  const viewSrc = readFileSync(path.join(frontendRoot, 'src/components/planner/TripItineraryView.tsx'), 'utf8');

  assert.match(tripServiceSrc, /export async function exportTripPdf/);
  assert.match(viewSrc, /handleExportPdf/);
  assert.match(viewSrc, /isExportingPdf/);
  assert.match(viewSrc, /Xuất PDF/);
  assert.doesNotMatch(pdfExportSrc, /text\/calendar|\.ics\b/i);
});
