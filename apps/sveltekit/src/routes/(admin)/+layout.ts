// El panel solo existe en el navegador: se prerenderiza un armazón vacío y todo lo demás
// (Supabase, sesión) ocurre en el cliente. Su código vive aparte del de la tienda.
export const ssr = false;
export const prerender = true;
