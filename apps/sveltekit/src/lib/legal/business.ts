/**
 * Datos legales del proveedor que exigen el Código de Protección al Consumidor (Ley N° 29571),
 * el Libro de Reclamaciones (D.S. N° 011-2011-PCM) y la Ley de Datos Personales (Ley N° 29733).
 *
 * Decisión del propietario (2026-12-20): negocio informal, sin publicar datos personales. Los
 * campos vacíos NO se muestran (ni como «Pendiente»); se usa solo lo que ya es público: nombre
 * comercial, WhatsApp y punto de recojo. No inventar datos. Cuando haya RUC, nombre del titular o
 * correo, basta con llenarlos aquí y aparecen solos en las políticas y el libro de reclamaciones.
 */
export interface BusinessIdentity {
	/** Nombre comercial que ve el cliente. */
	tradeName: string;
	/** Razón social (empresa) o nombre completo de la persona natural titular del RUC. */
	legalName: string;
	/** RUC de 11 dígitos; vacío mientras el negocio no tenga RUC (no se muestra). */
	ruc: string;
	/** Domicilio fiscal o del establecimiento, para notificaciones. */
	address: string;
	/** Correo para reclamos y derechos ARCO. */
	email: string;
	/** WhatsApp de atención, con código de país. */
	whatsapp: string;
	/** Ciudad del establecimiento. */
	city: string;
}

export const business: BusinessIdentity = {
	tradeName: 'Expresiones Eternas',
	legalName: '',
	ruc: '',
	// Punto de recojo que la tienda ya publica en Coordinar.
	address: 'Pje. Porvenir 149, Huancayo',
	email: '',
	whatsapp: '+51 956 744 914',
	city: 'Huancayo, Junín, Perú',
};

/** Filas del proveedor que se muestran (solo las que tienen dato). */
export function providerRows(identity: BusinessIdentity = business): [string, string][] {
	const rows: [string, string][] = [['Nombre comercial', identity.tradeName]];
	if (identity.legalName.trim() !== '') rows.push([identity.ruc.trim() === '' ? 'Titular' : 'Razón social', identity.legalName]);
	if (identity.ruc.trim() !== '') rows.push(['RUC', identity.ruc]);
	if (identity.address.trim() !== '') rows.push(['Punto de atención', identity.address]);
	if (identity.whatsapp.trim() !== '') rows.push(['WhatsApp', identity.whatsapp]);
	if (identity.email.trim() !== '') rows.push(['Correo', identity.email]);
	return rows.map(([label, value]) => [label, value.trim()]);
}

/** «el correo … o el WhatsApp …», o solo el WhatsApp si no hay correo. */
export function contactPhrase(identity: BusinessIdentity = business): string {
	const email = identity.email.trim();
	return email === '' ? `nuestro WhatsApp ${identity.whatsapp}` : `el correo ${email} o el WhatsApp ${identity.whatsapp}`;
}

/** Quién responde por la web, solo con los datos disponibles. */
export function providerPhrase(identity: BusinessIdentity = business): string {
	const name = identity.legalName.trim();
	const ruc = identity.ruc.trim();
	const who = name === '' ? `el negocio «${identity.tradeName}»` : `${name}${ruc === '' ? '' : ` (RUC ${ruc})`}, con nombre comercial «${identity.tradeName}»`;
	const where = identity.address.trim() === '' ? `, en ${identity.city}` : `, con punto de atención en ${identity.address.trim()} (${identity.city})`;
	return who + where;
}
