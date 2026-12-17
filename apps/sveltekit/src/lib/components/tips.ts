/** Consejos de Jashy por sección (main.dart `tipsBySection`, sin cuentas ni pagos). */
export const jashyTips = {
	home: [
		'¡Bienvenido a Expresiones! 💕 Encuentra aquí los mejores materiales y rosas eternas.',
		'🔍 Tip: Escribe el nombre o el color del producto que buscas.',
		'🚚 Realizamos envíos diarios a todo el Perú por Shalom y Olva Courier.'
	],
	catalog: [
		'🌸 Explora nuestros tonos de limpiapipas y papeles coreanos importados.',
		'📦 Descuentos por volumen: Precios por mayor automáticos a partir de 12 unidades.',
		'🎨 Toca cualquier producto para elegir el tono que más te guste.'
	],
	product: [
		'¡Me parece un excelente producto! 💕 Elige la cantidad y aprovecha los descuentos por mayor.',
		'✨ Insumos de calidad premium seleccionados con acabados duraderos para tus creaciones.',
		'📦 Precios especiales por mayor automáticos a partir de 12 unidades.'
	],
	cart: [
		'🛒 Revisa las cantidades de tus materiales antes de enviar tu cotización.',
		'💬 Al confirmar, tu pedido se enviará ordenado por WhatsApp para coordinar la entrega.',
		'🚚 Elige recojo local en Huancayo o envío a tu agencia favorita.'
	],
	help: [
		'❓ ¿Tienes dudas sobre pagos o envíos? Revisa las preguntas frecuentes.',
		'📲 Si prefieres atención directa, escríbenos a nuestro WhatsApp.'
	]
} as const;

export function tipsFor(pathname: string): readonly string[] {
	if (pathname === '/') return jashyTips.home;
	if (pathname.startsWith('/producto')) return jashyTips.product;
	if (pathname.startsWith('/catalogo')) return jashyTips.catalog;
	if (pathname.startsWith('/carrito') || pathname.startsWith('/coordinar') || pathname.startsWith('/revisar')) {
		return jashyTips.cart;
	}
	return jashyTips.help;
}
