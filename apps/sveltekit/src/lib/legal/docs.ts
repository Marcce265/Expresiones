/** Textos legales de la tienda (Perú). Los datos del titular vienen de business.ts. */
import { contactPhrase, providerPhrase } from './business.ts';
import type { LegalSection } from './labels.ts';

export { legalLabels, legalPaths as legalRoutes, type LegalSection } from './labels.ts';

export const LEGAL_POLICY_VERSION = '2026-12-PE-3';

export const legalSubtitles: Readonly<Record<LegalSection, string>> = {
	privacy: `Ley N° 29733 y Reglamento D.S. N° 016-2024-JUS · Perú (Versión ${LEGAL_POLICY_VERSION})`,
	terms: `Condiciones de uso, precios, entregas y derechos de autor · Perú (Versión ${LEGAL_POLICY_VERSION})`,
	refunds: `Garantía legal, cambios y devoluciones · Ley N° 29571 (Versión ${LEGAL_POLICY_VERSION})`,
	cookies: 'Solo almacenamiento técnico; analítica (Google Analytics y Microsoft Clarity) únicamente si la aceptas · Perú',
	claims: 'Hoja de Reclamación Virtual · D.S. N° 011-2011-PCM y Ley N° 31435 (INDECOPI)',
};

export interface LegalBlock {
	title: string;
	body: string;
}

/** Fecha de la versión vigente de los documentos legales (se muestra en cada página). */
export const LEGAL_UPDATED_AT = '25 de diciembre de 2026';

const titular = providerPhrase();
const contacto = contactPhrase();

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
		body: '• Cotización y coordinación del pedido: nombre, apellidos y celular; el DNI solo si eliges envío por agencia Shalom (la agencia lo exige para entregar la encomienda); la forma de entrega, la agencia, la fecha, el horario y tu nota. Se usan para preparar tu cotización, coordinar el pago y la entrega y comunicarnos contigo.\n• Cotización enviada: al pulsar «Enviar mensaje por WhatsApp» guardamos en nuestra base de datos tus productos y cantidades, tu nombre, tu celular, tu DNI si lo das, y los datos de entrega (forma de entrega, agencia, fecha, horario y nota). Con eso verificamos que el mensaje de WhatsApp coincida con lo que cotizaste y atendemos tu pedido. Te damos un código de verificación (COT-XXXX-XXXX) que va en el mensaje.\n• Constancia de aceptación: al coordinar guardamos tu nombre, celular, la versión de las políticas aceptadas y la fecha y hora, para poder demostrar que aceptaste los Términos y esta Política.\n• Libro de Reclamaciones: los datos de la Hoja de Reclamación (nombre, documento, domicilio, teléfono, correo, detalle y pedido), para atender tu reclamo o queja como exige la ley.\n• Seguridad: una huella cifrada (no reversible) de la dirección IP, para limitar abusos y registrar intentos sospechosos.\n• Medición de la tienda: conteos agregados y anónimos por día (visitas, desde qué tipo de dispositivo y desde qué sitio llegas, categorías y productos vistos o agregados al carrito, búsquedas, apertura del carrito y envío de cotizaciones). No incluyen tu nombre, teléfono ni IP y no usan cookies.\n• Estadísticas de visitas (solo si las aceptas): Google Analytics cuenta las visitas, las páginas vistas, el tipo de dispositivo, la ciudad aproximada y desde qué sitio llegas. No recibe tu nombre, teléfono ni DNI, y no la usamos para publicidad.\n• Mapa de calor (solo si lo aceptas): Microsoft Clarity registra de forma anónima cómo se usa la tienda (clics, desplazamiento y movimiento del cursor) para que podamos mejorarla. Se activa únicamente con tu consentimiento, no recibe lo que escribes en los formularios de coordinación ni en el Libro de Reclamaciones (están enmascarados) y nunca se carga en el panel de administración.\nNo pedimos tu dirección de domicilio para compras, ni datos de tarjetas, ni datos sensibles.',
	},
	{
		title: '3. Base para usar tus datos y si es obligatorio darlos',
		body: 'Tratamos tus datos con tu consentimiento libre, previo, expreso, informado e inequívoco (casillas separadas y nunca pre-marcadas al coordinar), para ejecutar la relación comercial que tú solicitas, y para cumplir obligaciones legales (Libro de Reclamaciones y constancia de consentimiento). Los datos marcados como obligatorios son necesarios para cotizar, coordinar o registrar tu reclamo: si no los proporcionas, no podremos atender esa solicitud. Puedes ver el catálogo sin dar ningún dato.',
	},
	{
		title: '4. Dónde se guardan y con quién se comparten',
		body: 'No vendemos ni alquilamos tus datos. Para que la web funcione trabajamos con estos proveedores, que actúan como encargados del tratamiento bajo sus propias medidas de seguridad:\n• Supabase Inc. (Estados Unidos): base de datos donde se guardan las cotizaciones enviadas, las constancias y las hojas de reclamación; los servidores están en São Paulo, Brasil.\n• Cloudflare Inc. (Estados Unidos): alojamiento y entrega segura de la web.\n• WhatsApp (Meta Platforms): solo cuando tú decides enviarnos tu cotización o un mensaje; ese envío se rige también por las condiciones de WhatsApp.\n• Microsoft Corporation (Estados Unidos), mediante Microsoft Clarity: solo si aceptas las cookies de analítica; actúa como encargado y recibe datos de uso anónimos de la tienda (páginas vistas, clics, desplazamiento, tipo de dispositivo y navegador, país aproximado). No recibe nombre, teléfono, DNI ni lo escrito en formularios. Puedes retirar tu permiso cuando quieras desde la Política de cookies.\n• Google LLC (Estados Unidos), mediante Google Analytics: solo si aceptas las cookies de analítica; recibe datos de uso de la tienda (páginas vistas, dispositivo, navegador, ciudad aproximada y origen de la visita). No recibe nombre, teléfono, DNI ni lo escrito en formularios, y tenemos apagadas sus funciones de publicidad. Puedes retirar tu permiso cuando quieras desde la Política de cookies.\n• OpenStreetMap Foundation (Reino Unido): muestra los mapas; tu navegador le pide las imágenes del mapa y por eso recibe tu dirección IP.\n• Shalom Empresarial S.A.C.: si eliges envío por agencia, le entregamos el nombre, DNI y celular del destinatario para despachar y entregar la encomienda.\nAlgunos de estos proveedores están fuera del Perú (Estados Unidos, Brasil, Reino Unido), por lo que hay un flujo transfronterizo de datos; al aceptar esta política lo autorizas. En el caso de Google Analytics y Microsoft Clarity, la transferencia internacional a Estados Unidos solo ocurre si aceptas la analítica. Solo entregaríamos datos a una autoridad cuando la ley lo exija.',
	},
	{
		title: '5. Cuánto tiempo los guardamos',
		body: '• Datos en tu dispositivo (carrito, borrador de coordinación, constancias locales): hasta que los borres con el botón de esta página o limpies tu navegador.\n• Cotizaciones enviadas (productos, nombre, celular, DNI y datos de entrega): 1 año desde su registro; luego se borran.\n• Constancias de aceptación: 2 años desde su registro.\n• Hojas de reclamación: al menos 2 años desde su registro, como exige la normativa del Libro de Reclamaciones.\n• Huellas de IP para limitar abusos: 24 horas. Registros de seguridad: 180 días.\n• Conversaciones de WhatsApp: mientras sean necesarias para atender tu pedido y su garantía.\nVencidos estos plazos, los datos se eliminan o se anonimizan.',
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
		body: 'Los precios se muestran en soles (S/) y son precios finales: no se les suma ningún impuesto ni cargo adicional. Los precios por mayor (por ejemplo docena o ciento) se aplican según la cantidad indicada en cada ficha. El costo del envío por agencia no está incluido y se informa antes de confirmar. Si por un error evidente un precio publicado no corresponde, te avisaremos antes de confirmar el pedido y podrás aceptarlo o desistir sin costo.',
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
		body: 'Solo si tú lo aceptas. Para que la tienda funcione no hace falta ninguna cookie: usamos únicamente el almacenamiento de tu navegador (ver punto 2). Si eliges «Aceptar» en el aviso, activamos dos herramientas gratuitas que instalan cookies de analítica: Google Analytics, que cuenta las visitas, y Microsoft Clarity, un mapa de calor. Si eliges «Solo lo necesario», o no eliges, no se carga ninguna de las dos ni se instala ninguna cookie. No usamos publicidad ni píxeles de redes sociales, y no vendemos tu navegación.',
	},
	{
		title: '2. Almacenamiento técnico en tu dispositivo',
		body: 'Para que la tienda funcione usamos el almacenamiento local de tu navegador (localStorage y sessionStorage), que se queda en tu dispositivo:\n• Carrito: los productos y cantidades que agregas. Hasta que los quites o borres tus datos.\n• Borrador de coordinación: tus datos y la forma de entrega, para no volver a escribirlos. Hasta que los borres.\n• Constancias de aceptación: copia local de las políticas que aceptaste. Hasta que las borres.\n• Guía de Jashy: si ya la viste o la silenciaste.\n• Aviso de cookies y tu elección sobre la analítica: que ya leíste el aviso y qué elegiste. Hasta que la cambies o la borres.\n• Medición anónima de la visita: marcas para no contar dos veces la misma visita, búsqueda o categoría. Se borran al cerrar el navegador.\n• Precarga: que ya viste la animación de inicio. Se borra al cerrar el navegador.\n• Sesión del panel de administración: solo para el personal autorizado.',
	},
	{
		title: '3. Google Analytics y Microsoft Clarity (solo con tu consentimiento)',
		body: 'Google Analytics\n• Qué es y para qué: de Google, cuenta cuántas personas visitan la tienda, qué páginas ven y desde dónde llegan. Tenemos apagadas sus funciones de publicidad.\n• Qué cookies instala: _ga y otra que empieza con _ga_ (distinguen un navegador de otro; hasta 2 años).\n• Quién lo trata: Google LLC (Estados Unidos). Más información en la política de privacidad de Google.\n\nMicrosoft Clarity\n• Qué es y para qué: Clarity, de Microsoft, graba de forma anónima cómo se usa la tienda (clics, desplazamiento, movimiento del cursor y mapas de calor) para que podamos mejorarla. No es publicidad ni te identifica por tu nombre.\n• Qué cookies instala: _clck (identifica el navegador, hasta 1 año), _clsk (une las páginas de una misma visita, hasta 1 día), CLID, ANONCHK, MR, MUID y SM (identificación anónima del navegador y control del servicio de Microsoft; duran desde minutos hasta unos 13 meses).\n• Qué no recibe: lo que escribes en los formularios de coordinación y en el Libro de Reclamaciones, que están enmascarados.\n• Quién lo trata: Microsoft Corporation (Estados Unidos) como encargado del tratamiento. Más información en la declaración de privacidad de Microsoft.\n\nPara las dos\n• Cuándo se cargan: solo si aceptas en el aviso o en esta página, y nunca en el panel de administración. Hay transferencia internacional de datos, que solo ocurre si aceptas.\n• Cómo retirar tu permiso: vuelve a elegir «Solo lo necesario» en el recuadro «Tu elección sobre la analítica» de esta misma página. Dejan de cargarse y se borran sus cookies. También puedes borrar las cookies desde tu navegador.',
	},
	{
		title: '4. Otros servicios externos que se cargan',
		body: 'Los mapas usan calles de OpenStreetMap (© colaboradores de OpenStreetMap, licencia ODbL, openstreetmap.org/copyright) y edificios de Overture Maps Foundation (overturemaps.org), que reúne datos abiertos de OpenStreetMap, Google y Microsoft; todo guardado en nuestra propia web. Solo si a un lugar le faltan sus calles se piden las imágenes a OpenStreetMap, que en ese caso recibe tu dirección IP. Los datos del catálogo se cargan desde nuestra base de datos (Supabase) y la web se entrega a través de Cloudflare. Ninguno de ellos instala cookies en esta web.',
	},
	{
		title: '5. ¿Necesitas aceptar algo?',
		body: 'El almacenamiento técnico es indispensable para el servicio que pides y no necesita tu consentimiento previo; te lo informamos al entrar. Las cookies de analítica de Google Analytics y Microsoft Clarity sí necesitan tu consentimiento y por eso solo se activan si pulsas «Aceptar». Puedes cambiar tu elección cuando quieras en esta página, y borrar todo el almacenamiento desde la Política de privacidad, botón «Borrar mis datos locales», o desde la configuración de tu navegador.',
	},
];

export const claimsIntro: LegalBlock = {
	title: 'Libro de Reclamaciones Virtual',
	body: 'Conforme al Código de Protección y Defensa del Consumidor (Ley N° 29571) y al Reglamento del Libro de Reclamaciones (D.S. N° 011-2011-PCM), ponemos a tu disposición nuestra Hoja de Reclamación Virtual:\n• RECLAMO: disconformidad relacionada con los productos o servicios.\n• QUEJA: disconformidad no relacionada con los productos o servicios, o malestar respecto a la atención al público.\nLa formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI. Te responderemos en un plazo no mayor a quince (15) días hábiles.',
};
