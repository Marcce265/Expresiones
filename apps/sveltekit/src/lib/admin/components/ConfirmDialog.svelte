<script lang="ts">
	import { sheet } from './ee/sheet.ts';

	interface Props {
		title: string;
		message: string;
		/** Acción segura (cerrar el aviso y seguir donde estaba). Recibe el foco al abrir. */
		cancelLabel: string;
		confirmLabel: string;
		/** `true`: la confirmación borra o descarta algo. */
		danger?: boolean;
		oncancel: () => void;
		onconfirm: () => void;
	}
	let { title, message, cancelLabel, confirmLabel, danger = false, oncancel, onconfirm }: Props = $props();
	const id = `confirm-${Math.random().toString(36).slice(2, 9)}`;
</script>

<!-- `#verify` del HTML aprobado: pregunta, explicación y dos botones. -->
<div class="ee" style:display="contents">
	<dialog use:sheet={{ onclose: oncancel }} role="alertdialog" aria-labelledby="{id}-title" aria-describedby="{id}-message" data-testid="confirm-dialog" data-danger={danger || undefined}>
		<h2 id="{id}-title">{title}</h2>
		<p id="{id}-message" style:margin="12px 0 18px">{message}</p>
		<div class="row">
			<button type="button" class="lift" data-autofocus onclick={oncancel}>{cancelLabel}</button>
			<button type="button" class="solid" onclick={onconfirm}>{confirmLabel}</button>
		</div>
	</dialog>
</div>
