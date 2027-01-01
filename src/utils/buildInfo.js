// Vite replaces this object for both the app and Android maintenance entry.
// Direct Node imports used by tests intentionally have no compiled metadata.
const compiled = import.meta.env?.VNDBEST_BUILD
export const buildInfo = Object.freeze(compiled || { version: 'unknown', revision: 'unknown', modified: null, builtAt: null })
