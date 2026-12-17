/**
 * Legacy compatibility module. PCP no longer ships or assumes a third-party
 * filament preset. Filament settings must come from the user's active slicer
 * profile and are passed to the 3MF exporter at runtime.
 *
 * @deprecated Use the active profile bundle supplied by the slicer integration.
 */
export const FILAMENTO_PLA = Object.freeze({});
