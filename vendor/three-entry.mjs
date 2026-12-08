// Bundled into vendor/three.iife.js by `npm run vendor` (esbuild). Exposes the official
// three.js build plus the one addon the harbour uses as a classic-script global, so the
// single-file game works from file:// with no network.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
globalThis.THREE = Object.assign({}, THREE, { BufferGeometryUtils });
