/** Textos legales de lib/screens/privacy_screen.dart (versión 2026-11-PE). */
export type LegalSection = 'privacy' | 'terms' | 'refunds' | 'cookies' | 'claims';

export const LEGAL_POLICY_VERSION = '2026-11-PE';

export const legalLabels: Readonly<Record<LegalSection, string>> = {
	privacy: 'Política de Privacidad',
	terms: 'Términos y Condiciones',
	refunds: 'Política de Reembolsos',
	cookies: 'Política de Cookies',
	claims: 'Libro de Reclamaciones',
};

/** Ruta de cada documento cuando se abre como página completa. */
export const legalRoutes: Readonly<Record<LegalSection, string>> = {
	privacy: '/privacidad',
	terms: '/terminos',
	refunds: '/entrega-devolucion',
	cookies: '/cookies',
	claims: '/libro-de-reclamaciones',
};

export const legalSubtitles: Readonly<Record<LegalSection, string>> = {
	privacy: `Ley N° 29733 y Reglamento D.S. N° 016-2024-JUS · Perú (Versión ${LEGAL_POLICY_VERSION})`,
	terms: `Condiciones de uso, precios, entregas y derechos de autor · Perú (Versión ${LEGAL_POLICY_VERSION})`,
	refunds: 'Garantía legal, cambios y devoluciones conforme a la Ley N° 29571 · INDECOPI',
	cookies: 'Transparencia sobre almacenamiento local estrictamente técnico · Perú',
	claims: 'Hoja de Reclamación Virtual · D.S. N° 011-2011-PCM y Ley N° 31435 (INDECOPI)',
};

export interface LegalBlock {
	title: string;
	body: string;
}

/** Bloques fijos de «Privacidad», antes de las secciones que edita el administrador. */
export const privacyIntro: readonly LegalBlock[] = [
	{
		title: 'Marco Legal Peruano (Ley N° 29733 y Nuevo Reglamento D.S. N° 016-2024-JUS)',
		body: 'Expresiones (Huancayo, Junín, Perú) garantiza la protección de tus datos personales conforme a la Ley N° 29733 — Ley de Protección de Datos Personales y su Reglamento aprobado por Decreto Supremo N° 016-2024-JUS. Aplicamos el principio de minimización de datos (Art. 7): únicamente solicitamos Nombre, Apellidos y Celular para coordinar recojos en tienda, y añadimos el número de DNI (8 dígitos) exclusivamente cuando eliges envío nacional por agencia Shalom (requisito legal de identificación exigido por la empresa de transporte para entregar encomiendas a mayores de edad). No solicitamos dirección domiciliaria privada ni datos de tarjetas bancarias o CVV.',
	},
	{
		title: 'Ubicación para buscar agencias',
		body: 'Si tocas «Agencias cerca de mí», el navegador puede pedir permiso para usar tu ubicación. Se usa en tu dispositivo para ordenar las agencias y mostrar la distancia. Expresiones no recibe ni guarda esa ubicación.',
	},
	{
		title: 'Consentimiento Libre, Expreso y Separado (Cero Casillas Pre-marcadas)',
		body: 'En cumplimiento del artículo 13.5 de la Ley N° 29733 y el D.S. N° 016-2024-JUS, ningún formulario de Expresiones utiliza casillas pre-marcadas ni agrupa autorizaciones en una sola casilla. El usuario otorga su consentimiento mediante dos casillas independientes: una para los Términos y Condiciones / Política de Reembolsos y otra para la Política de Privacidad, guardándose constancia auditable de la fecha, hora exacta, versión de la política y modalidad de aceptación.',
	},
	{
		title: 'Ejercicio de Derechos ARCO y Notificación de Seguridad',
		body: 'Como titular de tus datos personales puedes ejercer gratuitamente tus derechos de Acceso, Rectificación, Cancelación y Oposición (Derechos ARCO), así como revocar tu consentimiento en cualquier momento escribiendo a nuestro canal oficial de atención en WhatsApp (+51 956 744 914) o eliminando directamente tus datos locales con el botón al final de esta sección.',
	},
];

/** Secciones de «Privacidad» que muestra la tienda sin cuentas (`[1, 3, 4, 5, 6, 7]`). */
export const privacySectionIndexes = [1, 3, 4, 5, 6, 7] as const;

/** Textos fijos de las secciones 3 y 7 cuando no hay cuentas (la tienda web no las tiene). */
export const privacyFixedBodies: Readonly<Record<number, string>> = {
	3: 'Supabase almacena el catálogo y los días de entrega para mantener la información actualizada.',
	7: 'Los datos locales pueden borrarse desde esta pantalla. Para otras solicitudes, comunícate con Expresiones.',
};

export const termsBlocks: readonly LegalBlock[] = [
	{
		title: '1. Identificación del Proveedor y Alcance Comercial (Perú)',
		body: 'El presente sitio web y catálogo digital es operado por Expresiones, con sede de atención comercial y taller en Huancayo, Junín, Perú (canal oficial WhatsApp +51 956 744 914, horario de atención de Lunes a Sábado de 11:00 a. m. a 5:00 p. m.). Estos Términos y Condiciones regulan el uso del catálogo, cotizador, carrito y coordinación de pedidos conforme al Código de Protección y Defensa del Consumidor (Ley N° 29571 - INDECOPI) y al Código Civil Peruano.',
	},
	{
		title: '2. Precios en Soles (S/), Escalas por Mayor y Cotizaciones',
		body: 'Todos los precios exhibidos en el catálogo están expresados en Soles Peruanos (S/). Las tarifas por mayor (por ejemplo, desde 3 unidades, docena o ciento) se calculan automáticamente según las reglas vigentes publicadas en cada ficha de producto y son verificadas en el servidor al registrar la solicitud. Enviar la cotización por WhatsApp permite coordinar el pedido, sujeto a confirmación de pago y disponibilidad de stock.',
	},
	{
		title: '3. Modalidades de Entrega: Recojo en Huancayo y Envíos por Shalom',
		body: '• Recojo en tienda (Huancayo): El cliente selecciona entre las fechas y bloques horarios habilitados en el calendario. No tiene costo de envío.\n• Envío nacional por agencia Shalom: El pedido se despacha a la agencia Shalom elegida por el cliente. Por disposición de seguridad de transporte en el Perú, el destinatario debe ser mayor de edad y presentar su DNI físico original coincidente con los datos registrados. El costo del flete de transporte de Shalom es asumido por el comprador al recoger en agencia destino, salvo acuerdo distinto por escrito.',
	},
	{
		title: '4. Propiedad Intelectual y Derechos de Imagen (D.L. N° 822)',
		body: 'Conforme al Decreto Legislativo N° 822 (Ley sobre el Derecho de Autor en el Perú) y la Decisión 486 sobre Propiedad Industrial, la marca Expresiones, las fotografías propias de productos (limpiapipas, cintas satinadas, papeles coreanos, coronas, accesorios y ramos), las ilustraciones originales de la asistente Jashy, el diseño de interfaz y el código fuente son titularidad exclusiva de Expresiones o cuentan con autorización comercial legítima. Queda estrictamente prohibida su reproducción, clonación, raspado automatizado (web scraping) o entrenamiento de modelos de inteligencia artificial sin autorización escrita.',
	},
	{
		title: '5. Uso Legítimo del Sitio y Seguridad',
		body: 'El usuario se compromete a consignar datos veraces en sus solicitudes y a no realizar intentos de alteración de precios, inyección de código ni sobrecarga automatizada de los servidores. Toda actividad maliciosa es bloqueada y auditada por nuestros sistemas de seguridad.',
	},
];

export const refundsBlocks: readonly LegalBlock[] = [
	{
		title: '1. Garantía Legal y Derecho de Reposición o Reembolso (Ley N° 29571)',
		body: 'En estricto respeto al artículo 97 del Código de Protección y Defensa del Consumidor (Ley N° 29571 - INDECOPI), todo cliente tiene derecho a la reposición del producto, cambio por otro material o devolución íntegra del importe pagado cuando:\n• El producto entregado presente defectos de fabricación o daños de origen.\n• El material recibido no corresponda al modelo, color, medida o cantidad detallada en la cotización confirmada.',
	},
	{
		title: '2. Plazo y Procedimiento para Solicitar Cambios o Devoluciones',
		body: 'El cliente cuenta con un plazo de siete (7) días calendario contados desde la fecha de recojo en Huancayo o de retiro en la agencia Shalom para reportar cualquier incidencia a nuestro WhatsApp oficial (+51 956 744 914), adjuntando el número de cotización/comprobante y una fotografía o video breve del producto y su empaque sin haber sido utilizado ni alterado.',
	},
	{
		title: '3. Condiciones para Productos Personalizados o a Medida',
		body: 'Tratándose de arreglos florales eternos hechos a medida, ramos con dedicatorias personalizadas o cajas con nombres/frases específicas solicitadas por el cliente, una vez aprobada la personalización e iniciada su confección artesanal no procede la cancelación por simple cambio de opinión, manteniéndose intacta la garantía por cualquier defecto de elaboración.',
	},
	{
		title: '4. Plazos y Medios de Devolución de Dinero',
		body: 'Una vez verificado y aprobado el reembolso, Expresiones efectuará la devolución del dinero en un plazo máximo de tres (3) a cinco (5) días hábiles mediante el mismo canal utilizado por el cliente (Yape, Plin o transferencia bancaria), sin aplicar penalidades ni cobros ocultos. Si el error fue atribuible a Expresiones, nosotros asumimos íntegramente el costo de reenvío.',
	},
];

export const cookiesBlocks: readonly LegalBlock[] = [
	{
		title: '1. ¿Expresiones utiliza cookies publicitarias o de rastreo?',
		body: 'No. Expresiones NO utiliza cookies publicitarias, ni píxeles de seguimiento de redes sociales (Facebook Pixel, TikTok Pixel), ni Google Analytics, ni vende o comparte tu historial de navegación con terceros.',
	},
	{
		title: '2. Almacenamiento Local Estrictamente Técnico (Necesario)',
		body: 'Para que la tienda funcione correctamente en tu navegador o teléfono, utilizamos únicamente almacenamiento técnico local (localStorage / SharedPreferences) con cuatro finalidades indispensables:\n• Guardar temporalmente los productos que agregas a tu carrito para que no se pierdan al cambiar de pantalla.\n• Recordar tu borrador de datos de coordinación en tu propio dispositivo.\n• Mantener activa tu sesión segura (token JWT de Supabase Auth) si decides iniciar sesión.\n• Guardar la constancia técnica de que fuiste informado sobre nuestras políticas legales.',
	},
	{
		title: '3. ¿Se requiere consentimiento para cookies técnicas?',
		body: 'Conforme a los lineamientos de la Autoridad Nacional de Protección de Datos Personales del Perú (ANPD) y estándares internacionales de privacidad, el almacenamiento técnico estrictamente necesario para prestar el servicio solicitado por el usuario (como mantener el carrito de compras) está exento de bloqueo previo. Aun así, te informamos de forma transparente al ingresar y te permitimos vaciar todo el almacenamiento local en cualquier momento desde la pestaña "Política de Privacidad" → "Borrar datos de este dispositivo".',
	},
];

export const claimsIntro: LegalBlock = {
	title: 'Libro de Reclamaciones Virtual (D.S. N° 011-2011-PCM y Ley N° 31435)',
	body: 'Conforme al Código de Protección y Defensa del Consumidor (Ley N° 29571), ponemos a tu disposición nuestra Hoja de Reclamación Virtual:\n• RECLAMO: Disconformidad relacionada directamente con los productos o servicios adquiridos.\n• QUEJA: Disconformidad no relacionada a los bienes o servicios, o malestar respecto a la atención al público.\nLa formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI. El proveedor debe dar respuesta en un plazo no mayor a quince (15) días hábiles improrrogables.',
};

export interface ClaimInput {
	type: 'Reclamo' | 'Queja';
	name: string;
	dni: string;
	phone: string;
	detail: string;
	request: string;
}

/** Validación de `_submitClaimBook`: devuelve el mensaje de error o `null`. */
export function claimError(claim: ClaimInput): string | null {
	if (claim.name.length < 3 || claim.dni.length < 8 || claim.phone.length < 9 || claim.detail.length < 10) {
		return `Completa tu nombre, DNI (8 dígitos), celular y el detalle del ${claim.type}.`;
	}
	return null;
}

/** Mensaje de la Hoja de Reclamación (`_submitClaimBook`). */
export function claimMessage(claim: ClaimInput, now: Date): { code: string; text: string } {
	const two = (value: number): string => String(value).padStart(2, '0');
	const code = `LR-${now.getFullYear()}-${String(now.getTime()).slice(7)}`;
	const text = [
		'📖 *HOJA DE RECLAMACIÓN VIRTUAL · EXPRESIONES*',
		`Código de Hoja: ${code}`,
		`Fecha y hora: ${two(now.getDate())}/${two(now.getMonth() + 1)}/${now.getFullYear()} ${two(now.getHours())}:${two(now.getMinutes())}`,
		`Tipo: ${claim.type} (Ley N° 29571 - INDECOPI)`,
		`Consumidor: ${claim.name}`,
		`DNI/CE: ${claim.dni}`,
		`Teléfono: ${claim.phone}`,
		`Detalle: ${claim.detail}`,
		...(claim.request === '' ? [] : [`Pedido del consumidor: ${claim.request}`]),
		'Plazo legal de atención: Máximo 15 días hábiles (Ley N° 31435).',
	].join('\n');
	return { code, text };
}
