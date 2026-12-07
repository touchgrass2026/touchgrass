import { requireOptionalNativeModule } from 'expo';

/**
 * Whether this app build ships a native module. Over-the-air updates reach every build with the same app version,
 * including ones made before a native module was added, so code that needs one must check first (D-233).
 */
export function hasNativeModule(name: string): boolean {
  return requireOptionalNativeModule(name) !== null;
}
