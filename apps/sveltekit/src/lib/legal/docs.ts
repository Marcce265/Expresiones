/** Textos legales de la tienda (Perú). Los datos del titular vienen de business.ts. */
import { business, businessField } from './business.ts';
export type LegalSection = 'privacy' | 'terms' | 'refunds' | 'cookies' | 'claims';

export const LEGAL_POLICY_VERSION = '2026-12-PE';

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
	refunds: `Garantía legal, cambios y devoluciones · Ley N° 29571 (Versión ${LEGAL_POLICY_VERSION})`,
	cookies: 'Sin cookies: solo almacenamiento técnico en tu dispositivo · Perú',
	claims: 'Hoja de Reclamación Virtual · D.S. N° 011-2011-PCM y Ley N° 31435 (INDECOPI)',
};

export interface LegalBlock {
	title: string;
	body: string;
}

/** Fecha de la versión vigente de los documentos legales (se muestra en cada página). */
export const LEGAL_UPDATED_AT = '20 de diciembre de 2026';

const b = business;
const titular = `${businessField(b.legalName)} (RUC ${businessField(b.ruc)}), con nombre comercial «${b.tradeName}» y domicilio en ${businessField(b.address)}, ${b.city}`;
const contacto = `el correo ${businessField(b.email)} o el WhatsApp ${b.whatsapp}`;

/**
 * Política de privacidad completa (Ley N° 29733 y su Reglamento, D.S. N° 016-2024-JUS).
 * Se define en el código (no la edita el panel) para que nunca quede incompleta.
 */
export const privacyIntro: readonly LegalBlock[] = [
	{
		title: '1. Quién es responsable de tus datos',
		body: `El titular del banco de datos personales y responsable de su tratamiento es ${titular}. Puedes comunicarte con nosotros por ${contacto}. Esta política se rige por la Ley N° 29733, Ley de Protección de Datos Personales, y su Reglamento aprobado por Decreto Supremo N° 016-2024-JUS.`,
	},
	{
		title: '2. Qué datos recogemos y para qué',
		body: '• Cotización y coordinación del pedido: nombre, apellidos y celular; el DNI solo si eliges envío por agencia Shalom (la agencia lo exige para entregar la encomienda); la forma de entrega, la agencia, la fecha, el horario y tu nota. Se usan para preparar tu cotización, coordinar el pago y la entrega y comunicarnos contigo.\n• Constancia de aceptación: al coordinar guardamos tu nombre, celular, la versión de las políticas aceptadas y la fecha y hora, para poder demostrar que aceptaste los Términos y esta Política.\n• Libro de Reclamaciones: los datos de la Hoja de Reclamación (nombre, documento, domicilio, teléfono, correo, detalle y pedido), para atender tu reclamo o queja como exige la ley.\n• Seguridad: una huella cifrada (no reversible) de la dirección IP, para limitar abusos y registrar intentos sospechosos.\n• Medición del catálogo: conteos agregados y anónimos de productos vistos y agregados al carrito y de búsquedas sin resultado. No incluyen tu nombre, teléfono ni IP.\nNo pedimos tu dirección de domicilio para compras, ni datos de tarjetas, ni datos sensibles.',
	},
	{
		title: '3. Base para usar tus datos y si es obligatorio darlos',
		body: 'Tratamos tus datos con tu consentimiento libre, previo, expreso, informado e inequívoco (casillas separadas y nunca pre-marcadas al coordinar), para ejecutar la relación comercial que tú solicitas, y para cumplir obligaciones legales (Libro de Reclamaciones y constancia de consentimiento). Los datos marcados como obligatorios son necesarios para cotizar, coordinar o registrar tu reclamo: si no los proporcionas, no podremos atender esa solicitud. Puedes ver el catálogo sin dar ningún dato.',
	},
	{
		title: '4. Dónde se guardan y con quién se comparten',
		body: 'No vendemos ni alquilamos tus datos. Para que la web funcione trabajamos con estos proveedores, que actúan como encargados del tratamiento bajo sus propias medidas de seguridad:\n• Supabase Inc. (Estados Unidos): base de datos donde se guardan las constancias y las hojas de reclamación; los servidores están en São Paulo, Brasil.\n• Cloudflare Inc. (Estados Unidos): alojamiento y entrega segura de la web.\n• WhatsApp (Meta Platforms): solo cuando tú decides enviarnos tu cotización o un mensaje; ese envío se rige también por las condiciones de WhatsApp.\n• OpenStreetMap Foundation (Reino Unido): muestra los mapas; tu navegador le pide las imágenes del mapa y por eso recibe tu dirección IP.\n• Shalom Empresarial S.A.C.: si eliges envío por agencia, le entregamos el nombre, DNI y celular del destinatario para despachar y entregar la encomienda.\nAlgunos de estos proveedores están fuera del Perú, por lo que hay un flujo transfronterizo de datos; al aceptar esta política lo autorizas. Solo entregaríamos datos a una autoridad cuando la ley lo exija.',
	},
	{
		title: '5. Cuánto tiempo los guardamos',
		body: '• Datos en tu dispositivo (carrito, borrador de coordinación, constancias locales): hasta que los borres con el botón de esta página o limpies tu navegador.\n• Constancias de aceptación: 2 años desde su registro.\n• Hojas de reclamación: al menos 2 años desde su registro, como exige la normativa del Libro de Reclamaciones.\n• Huellas de IP para limitar abusos: 24 horas. Registros de seguridad: 180 días.\n• Conversaciones de WhatsApp: mientras sean necesarias para atender tu pedido y su garantía.\nVencidos estos plazos, los datos se eliminan o se anonimizan.',
	},
	{
		title: '6. Tus derechos (ARCO) y cómo ejercerlos',
		body: `Puedes ejercer en cualquier momento y gratis tus derechos de información, acceso, rectificación, cancelación (supresión) y oposición, y revocar tu consentimiento, escribiendo a ${contacto}. Indica tu nombre, el derecho que quieres ejercer y adjunta una copia de tu documento de identidad (o del poder si actúas por otra persona). Responderemos en los plazos del Reglamento: hasta 8 días hábiles para el derecho de información, 20 días hábiles para el de acceso y 10 días hábiles para rectificación, cancelación u oposición. Si consideras que no atendimos tu solicitud, puedes presentar una reclamación ante la Autoridad Nacional de Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.`,
	},
	{
		title: '7. Cómo protegemos tus datos',
		body: 'La web funciona solo con conexión cifrada (HTTPS). En la base de datos, solo el personal autorizado puede leer las constancias y reclamos, y además debe ingresar con contraseña y un código de verificación (doble factor). Aplicamos límites contra el envío masivo, validamos cada dato en el servidor y registramos la actividad sospechosa. Si ocurriera un incidente de seguridad que afecte tus datos, lo comunicaremos a la Autoridad y, cuando corresponda, a ti.',
	},
	{
		title: '8. Menores de edad',
		body: 'Las compras y la coordinación deben hacerlas personas mayores de 18 años. Si eres menor de edad, pide a tu madre, padre o apoderado que coordine por ti. Si un menor nos dio sus datos sin autorización, escríbenos para eliminarlos.',
	},
	{
		title: '9. Cambios a esta política',
		body: `Si cambiamos esta política publicaremos la nueva versión en esta página con su fecha. Si el cambio afecta la forma en que usamos tus datos, te pediremos de nuevo tu aceptación al coordinar. Versión ${LEGAL_POLICY_VERSION}, vigente desde el ${LEGAL_UPDATED_AT}.`,
	},
];

/** La política completa vive en `privacyIntro`; ya no se muestran secciones editables. */
export const privacySectionIndexes = [] as const;
export const privacyFixedBodies: Readonly<Record<number, string>> = {};

export const termsBlocks: readonly LegalBlock[] = [
	{
		title: '1. Quiénes somos',
		body: `Esta web y catálogo es de ${titular}. Atención: ${contacto}. Estos Términos regulan el uso del catálogo, el carrito, la cotización y la coordinación de pedidos, conforme al Código de Protección y Defensa del Consumidor (Ley N° 29571) y al Código Civil.`,
	},
	{
		title: '2. Cómo se hace un pedido',
		body: 'La web no cobra ni procesa pagos. Al «Coordinar» armas una cotización y nos la envías por WhatsApp. El pedido queda confirmado solo cuando te respondemos confirmando disponibilidad, precio total y entrega, y se recibe el pago por los medios que te indiquemos (por ejemplo Yape, Plin o transferencia). Hasta entonces la cotización no obliga a ninguna de las partes.',
	},
	{
		title: '3. Precios',
		body: 'Los precios se muestran en soles (S/) e incluyen todos los cargos del producto; los precios por mayor (por ejemplo docena o ciento) se aplican según la cantidad indicada en cada ficha. El costo del envío por agencia no está incluido y se informa antes de confirmar. Si por un error evidente un precio publicado no corresponde, te avisaremos antes de confirmar el pedido y podrás aceptarlo o desistir sin costo. Emitimos el comprobante de pago que corresponda según las normas de SUNAT.',
	},
	{
		title: '4. Entregas',
		body: '• Recojo en Huancayo: eliges un día y un horario de los que muestra el calendario de la web; no tiene costo.\n• Envío por agencia Shalom: despachamos a la agencia que elijas. El destinatario debe ser mayor de edad y presentar su DNI. El flete lo paga el comprador al recoger, salvo que acordemos otra cosa por escrito.\nLos días y horarios de atención son los que muestra el calendario de la web en cada momento.',
	},
	{
		title: '5. Garantía, cambios y reclamos',
		body: 'Tienes la garantía legal que reconoce el Código de Protección y Defensa del Consumidor. Las condiciones de cambio y devolución están en la Política de entrega y devolución. Puedes presentar un reclamo o queja en nuestro Libro de Reclamaciones Virtual, sin perjuicio de acudir al INDECOPI.',
	},
	{
		title: '6. Propiedad intelectual',
		body: 'La marca Expresiones Eternas, las fotografías de productos, las ilustraciones de Jashy, los textos y el diseño de la web pertenecen a su titular o se usan con autorización (Decreto Legislativo N° 822 y Decisión 486). No está permitido copiarlos, descargarlos de forma automatizada (scraping) ni usarlos para entrenar sistemas de inteligencia artificial sin autorización escrita.',
	},
	{
		title: '7. Uso correcto de la web',
		body: 'Te comprometes a dar datos verdaderos y a no intentar alterar precios, introducir código, sobrecargar los servidores ni acceder a zonas restringidas. Bloqueamos y registramos ese tipo de actividad.',
	},
	{
		title: '8. Cambios, ley aplicable y contacto',
		body: `Podemos actualizar estos Términos; la versión vigente es la publicada en esta página (versión ${LEGAL_POLICY_VERSION}, vigente desde el ${LEGAL_UPDATED_AT}). Se aplican las leyes del Perú. Para cualquier consulta escríbenos a ${contacto}.`,
	},
];

export const refundsBlocks: readonly LegalBlock[] = [
	{
		title: '1. Garantía legal',
		body: 'Conforme al Código de Protección y Defensa del Consumidor (Ley N° 29571), si el producto tiene un defecto o no corresponde a lo confirmado (modelo, color, medida o cantidad), puedes elegir entre la reparación o reposición del producto, el cambio por otro de igual valor o la devolución del dinero pagado.',
	},
	{
		title: '2. Cómo pedir un cambio o devolución',
		body: `Escríbenos a ${contacto} con el número de tu cotización o comprobante y una foto o video del producto y su empaque. Te recomendamos hacerlo dentro de los 7 días calendario desde que recibiste el pedido, para revisar el producto en buen estado; este plazo no limita tu garantía legal ni tu derecho a presentar un reclamo.`,
	},
	{
		title: '3. Productos personalizados',
		body: 'Los arreglos y productos hechos a pedido con nombres, frases o diseños que tú solicitas no se pueden cancelar por cambio de opinión una vez aprobada la personalización y empezada su elaboración. Mantienen siempre la garantía por defectos de elaboración.',
	},
	{
		title: '4. Devolución del dinero y costos de envío',
		body: 'Si corresponde una devolución, la haremos en un plazo máximo de 5 días hábiles después de aprobarla, por el mismo medio de pago (Yape, Plin o transferencia), sin cobros adicionales. Si el problema fue nuestro, asumimos el costo del reenvío.',
	},
];

export const cookiesBlocks: readonly LegalBlock[] = [
	{
		title: '1. ¿Usamos cookies?',
		body: 'No. Esta web no instala cookies propias ni de terceros: no usamos publicidad, píxeles de redes sociales, Google Analytics ni otras herramientas de rastreo, y no vendemos ni compartimos tu navegación.',
	},
	{
		title: '2. Almacenamiento técnico en tu dispositivo',
		body: 'Para que la tienda funcione usamos el almacenamiento local de tu navegador (localStorage y sessionStorage), que se queda en tu dispositivo:\n• Carrito: los productos y cantidades que agregas. Hasta que los quites o borres tus datos.\n• Borrador de coordinación: tus datos y la forma de entrega, para no volver a escribirlos. Hasta que los borres.\n• Constancias de aceptación: copia local de las políticas que aceptaste. Hasta que las borres.\n• Guía de Jashy: si ya la viste o la silenciaste.\n• Aviso de cookies: que ya leíste este aviso.\n• Precarga: que ya viste la animación de inicio. Se borra al cerrar el navegador.\n• Sesión del panel de administración: solo para el personal autorizado.',
	},
	{
		title: '3. Servicios externos que se cargan',
		body: 'Los mapas se cargan desde OpenStreetMap, que recibe tu dirección IP para enviarte las imágenes del mapa. Los datos del catálogo se cargan desde nuestra base de datos (Supabase) y la web se entrega a través de Cloudflare. Ninguno de ellos instala cookies en esta web.',
	},
	{
		title: '4. ¿Necesitas aceptar algo?',
		body: 'Como solo usamos almacenamiento técnico indispensable para el servicio que pides, no hace falta tu consentimiento previo; te lo informamos al entrar. Puedes borrar todo este almacenamiento cuando quieras desde la Política de privacidad, botón «Borrar mis datos locales», o desde la configuración de tu navegador.',
	},
];

export const claimsIntro: LegalBlock = {
	title: 'Libro de Reclamaciones Virtual',
	body: 'Conforme al Código de Protección y Defensa del Consumidor (Ley N° 29571) y al Reglamento del Libro de Reclamaciones (D.S. N° 011-2011-PCM), ponemos a tu disposición nuestra Hoja de Reclamación Virtual:\n• RECLAMO: disconformidad relacionada con los productos o servicios.\n• QUEJA: disconformidad no relacionada con los productos o servicios, o malestar respecto a la atención al público.\nLa formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI. Te responderemos en un plazo no mayor a quince (15) días hábiles.',
};
