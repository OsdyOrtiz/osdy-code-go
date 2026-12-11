let script: string | undefined;

/**
 * The bundled Mermaid (assets/genui/mermaidTiny.ts, ~3 MB), required on the first canvas surface drawn rather than at
 * startup.
 */
export function mermaidScript(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy on purpose: ~3 MB only when first drawn.
  script ??= (require('../../../assets/genui/mermaidTiny') as { default: string }).default;
  return script;
}
