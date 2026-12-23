// La precarga con el sello sale solo al entrar a la tienda (una vez por sesión), no en cada recarga.
// Archivo aparte (no script en línea) para que la política de seguridad (CSP) no permita scripts en línea.
try {
	if (!new URLSearchParams(location.search).has('carga') && sessionStorage.getItem('exp-tienda-carga-vista')) document.documentElement.classList.add('sin-carga');
} catch (e) {}
