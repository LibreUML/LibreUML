/** Only who arranges a diagram pays for loading it. */
export const loadDagre = async () => (await import('dagre')).default;
