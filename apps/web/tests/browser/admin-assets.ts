import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';

export async function serveAdminAssets(path: string, response: ServerResponse) {
  const type =
    path === '/admin/panel.css'
      ? 'text/css'
      : path === '/admin/imaging/editors.mjs'
        ? 'text/javascript'
        : /^\/_astro\/[\w.-]+\.woff2$/u.test(path)
          ? 'font/woff2'
          : null;
  if (!type) return false;
  const contents = await readFile(
    new URL('../../dist' + path, import.meta.url),
  );
  response.writeHead(200, { 'Content-Type': type }).end(contents);
  return true;
}
