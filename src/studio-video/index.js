/**
 * Remotion entry point (bundle with @remotion/bundler: entryPoint = src/studio-video/index.js).
 * Everything under src/studio-video uses relative imports only: the Remotion bundler does not know
 * the "@/" alias, and the same files also run in the browser via @remotion/player.
 */
import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root.js";

registerRoot(RemotionRoot);
