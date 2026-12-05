type AssetContext = {
  request: Request;
  next(): Promise<Response>;
};

export function onRequestGet({ request, next }: AssetContext) {
  const url = new URL(request.url);
  if (
    url.origin !== 'https://expresiones-astro-staging.pages.dev' &&
    !(
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname)
    )
  ) {
    return new Response(null, {
      status: 403,
      headers: { 'Cache-Control': 'no-store, private' },
    });
  }
  return next();
}
