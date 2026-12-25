// La tienda anterior (Flutter) vivía en esta misma dirección y dejaba copias guardadas en el celular.
// Este archivo las borra, se da de baja y recarga la página para que se vea la tienda de ahora.
'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const names = await caches.keys();
			await Promise.all(names.filter((name) => name.startsWith('flutter-')).map((name) => caches.delete(name)));
			await self.registration.unregister();
			const pages = await self.clients.matchAll({ type: 'window' });
			await Promise.all(pages.map((page) => page.navigate(page.url).catch(() => null)));
		})()
	);
});
