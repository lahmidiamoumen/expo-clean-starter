# Compatibility

The starter pins Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6, Node 26 and pnpm 10. Android and iOS are the supported production targets. A web development shell exists only to expose the unsupported-storage message; it is excluded from release export. Encrypted offline workspaces and device authentication require a native development/production build because Expo Go and web do not provide this configuration.

Android builds can be produced on Linux/macOS/Windows with the Android toolchain. Local iOS native builds require macOS and Xcode. EAS can build either platform after the adopter supplies project ownership, bundle identifiers, credentials and signing configuration.
