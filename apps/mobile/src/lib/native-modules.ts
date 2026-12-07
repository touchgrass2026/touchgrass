import { requireOptionalNativeModule } from 'expo';

/**
 * Whether this app build ships a native module. Over-the-air updates reach every build with the same app version,
 * including ones made before a native module was added, so code that needs one must check first (D-233).
 */
export function hasNativeModule(name: string): boolean {
  return requireOptionalNativeModule(name) !== null;
}

interface ExpoGlobal {
  getViewConfig?: (moduleName: string, viewName?: string) => unknown;
}

/**
 * Whether this app build ships a native view of an Expo module (D-234). Rendering a view the build lacks crashes,
 * so check before rendering one that was added after the last store build. The view registry is asked first
 * (`expo.getViewConfig`, what `requireNativeView` itself reads); without it, the module's presence decides.
 */
export function hasNativeView(moduleName: string, viewName: string): boolean {
  const expo = (globalThis as { expo?: ExpoGlobal }).expo;
  if (typeof expo?.getViewConfig === 'function') {
    try {
      const config = expo.getViewConfig(moduleName, viewName);
      return config !== null && config !== undefined;
    } catch {
      return false;
    }
  }
  return hasNativeModule(moduleName);
}
