/**
 * The node editor's pure model (wave 2 of docs/infinite-canvas-port.md): types, port geometry, the graph helpers that feed
 * the canvas, connection rules, undo history, type materialisation, the JSON format and the runtime contract. No DOM and no
 * element; the `ge-node-editor` element and the runtime join this entry in later waves.
 *
 * Re-exports the three canvas value types so an addon can talk in world coordinates without importing the canvas entry.
 */
export type { CanvasPoint, CanvasRect, CanvasViewport } from '../infinite-canvas.types.js';
export { computed, signal, type ReadSignal, type SignalEquality, type WritableSignal } from '../../shared/read-signal.js';
export * from './node-editor.graph.js';
export * from './node-editor.history.js';
export * from './node-editor.layout.js';
export * from './node-editor.materialize.js';
export type * from './node-editor.runtime.types.js';
export * from './node-editor.serialize.js';
export type * from './node-editor.types.js';
export * from './node-editor.validate.js';
