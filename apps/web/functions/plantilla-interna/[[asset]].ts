interface Context {
  request: Request;
  env: { ASSETS: { fetch(request: Request): Promise<Response> } };
}

export async function onRequest({ env, request }: Context) {
  const page = await env.ASSETS.fetch(
    new Request(new URL('/404.html', request.url)),
  );
  return new Response(request.method === 'HEAD' ? null : page.body, {
    status: 404,
    headers: page.headers,
  });
}
