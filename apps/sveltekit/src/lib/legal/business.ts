/**
 * Datos legales del proveedor que exigen el Código de Protección al Consumidor (Ley N° 29571),
 * el Libro de Reclamaciones (D.S. N° 011-2011-PCM) y la Ley de Datos Personales (Ley N° 29733).
 *
 * IMPORTANTE: los campos vacíos se muestran como «Pendiente» en la web. No inventar datos:
 * los completa el propietario (nombre del titular, domicilio y correo de atención).
 * El RUC es opcional mientras el negocio no esté inscrito en SUNAT: si está vacío no se muestra.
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
	address: '',
	email: '',
	whatsapp: '+51 956 744 914',
	city: 'Huancayo, Junín, Perú',
};

/** Texto de un dato legal, o «Pendiente» si el propietario aún no lo completó. */
export function businessField(value: string): string {
	return value.trim() === '' ? 'Pendiente' : value.trim();
}

/** true cuando están todos los datos que exige la ley para publicar. */
export function businessComplete(identity: BusinessIdentity = business): boolean {
	const ruc = identity.ruc.trim();
	return [identity.legalName, identity.address, identity.email].every((value) => value.trim() !== '')
		&& (ruc === '' || /^\d{11}$/.test(ruc));
}
