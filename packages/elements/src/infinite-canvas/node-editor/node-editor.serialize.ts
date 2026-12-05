/**
 * The graph as a versioned JSON document.
 *
 * One format serves four jobs — save/load, the `executeRemote` payload shape,
 * undo snapshots, and e2e fixtures — which is the reason the base owns it
 * rather than leaving every consumer to invent one.
 *
 * `version` is present from v1 so a migration has somewhere to hook, rather
 * than being added in a hurry the first time the shape changes.
 */
import { NODE_DEFAULT_WIDTH } from './node-editor.layout.js';
import type { EditorNode, NodeConnection, NodeId, NodePort } from './node-editor.types.js';

export const GRAPH_FORMAT_VERSION = 1;

/** One node, as stored. Geometry the editor derives is deliberately absent. */
export interface SerializedNode {
    readonly id: NodeId;
    readonly type?: string;
    readonly x: number;
    readonly y: number;
    readonly width?: number;
    readonly title?: string;
    readonly subtitle?: string;
    /** Only for an untyped node: a typed node's ports come from its definition. */
    readonly ports?: readonly NodePort[];
    /** Only for an untyped node, like `ports`. */
    readonly accent?: string;
    readonly bodyHeight?: number;
    readonly locked?: boolean;
    /** Per-node state. Must be JSON-safe — see {@link findUnserializableState}. */
    readonly state?: unknown;
}

/**
 * One connection, as stored.
 *
 * `from`/`to` are tuples rather than four flat fields: an endpoint is a single
 * concept, and the pair reads the way the graph does.
 */
export interface SerializedConnection {
    readonly id: string;
    readonly from: readonly [NodeId, string];
    readonly to: readonly [NodeId, string];
}

export interface SerializedGraph {
    readonly version: number;
    readonly nodes: readonly SerializedNode[];
    readonly connections: readonly SerializedConnection[];
}

/** What a deserialised document produces. */
export interface DeserializedGraph {
    readonly nodes: readonly EditorNode[];
    readonly connections: readonly NodeConnection[];
    readonly states: ReadonlyMap<NodeId, unknown>;
}

/**
 * Width a node falls back to when the document does not carry one: the width
 * `addNode` gives a new node. (Angular falls back to 190 here and inserts at
 * 180, so a node loaded without a width came back 10px wider than one added.)
 */
const DEFAULT_WIDTH = NODE_DEFAULT_WIDTH;

/**
 * Serialise.
 *
 * `height` is never written: it is derived from the port count, and storing a
 * value that disagrees with the rendered card would put every port anchor in
 * the wrong place on load. Ports and accent are written only for a node with
 * no `type`: a typed node's come from its definition. (Angular never writes
 * them, so a structural graph lost every port, and with them every wire, on a
 * round trip.) `subtitle`, `bodyHeight` and `locked` are written when set.
 *
 * Pass the AUTHORED nodes (the editor's `nodes`), not the rendered ones: a
 * materialised typed node carries its type's label as `title`, which would be
 * saved as an authored override.
 */
export function serializeGraph(
    nodes: readonly EditorNode[],
    connections: readonly NodeConnection[],
    states: ReadonlyMap<NodeId, unknown> = new Map(),
): SerializedGraph {
    return {
        version: GRAPH_FORMAT_VERSION,
        nodes: nodes.map(node => {
            const state = states.get(node.id);
            const untyped = node.type === undefined;
            return {
                id: node.id,
                ...(untyped ? {} : { type: node.type }),
                x: node.x,
                y: node.y,
                width: node.width,
                title: node.title,
                ...(node.subtitle === undefined ? {} : { subtitle: node.subtitle }),
                ...(untyped && node.ports !== undefined ? { ports: node.ports.map(port => ({ ...port })) } : {}),
                ...(untyped && node.accent !== undefined ? { accent: node.accent } : {}),
                ...(node.bodyHeight === undefined ? {} : { bodyHeight: node.bodyHeight }),
                ...(node.locked === undefined ? {} : { locked: node.locked }),
                ...(state === undefined ? {} : { state }),
            };
        }),
        connections: connections.map(c => ({
            id: c.id,
            from: [c.source, c.sourcePort] as const,
            to: [c.target, c.targetPort] as const,
        })),
    };
}

/** Raised when a document cannot be read, saying which part and why. */
export class GraphFormatError extends Error {
    constructor(message: string) {
        super(`node-editor: ${message}`);
        this.name = 'GraphFormatError';
    }
}

/**
 * Deserialise.
 *
 * Validates rather than trusting: a graph document is data from disk or from
 * the network, and a malformed one should say what is wrong instead of
 * producing a half-built editor that fails later somewhere unrelated.
 */
export function deserializeGraph(input: unknown): DeserializedGraph {
    const graph = input as Partial<SerializedGraph> | null;
    if (!graph || typeof graph !== 'object') {
        throw new GraphFormatError('graph document is not an object.');
    }
    if (typeof graph.version !== 'number') {
        throw new GraphFormatError('graph document has no version.');
    }
    if (graph.version > GRAPH_FORMAT_VERSION) {
        throw new GraphFormatError(
            `graph document is version ${graph.version}, but this build reads up to ${GRAPH_FORMAT_VERSION}.`,
        );
    }
    if (!Array.isArray(graph.nodes) || !Array.isArray(graph.connections)) {
        throw new GraphFormatError('graph document must have `nodes` and `connections` arrays.');
    }

    // Each entry is checked too, not only the envelope: Angular trusted them, so a
    // null node or a connection without `from` threw a bare TypeError, and a node
    // without coordinates reached the canvas as NaN geometry.
    const states = new Map<NodeId, unknown>();
    const known = new Set<NodeId>();
    const nodes: EditorNode[] = (graph.nodes as unknown[]).map((entry, index) => {
        const node = readNode(entry, index);
        if (known.has(node.id)) throw new GraphFormatError(`node ${index} repeats the id “${node.id}”.`);
        known.add(node.id);
        if (node.state !== undefined) states.set(node.id, node.state);
        const untyped = node.type == null;
        return {
            id: node.id,
            // `null` (JSON from other tools) means untyped, as `undefined` does.
            type: node.type ?? undefined,
            x: node.x,
            y: node.y,
            width: node.width ?? DEFAULT_WIDTH,
            // Derived on load from the port count, never read from the document.
            height: 0,
            // A typed node with no authored title takes its type's label when it is
            // materialised; falling back to the id here would pin the id as an
            // authored title (Angular: an "Add" node came back titled `std-add-1`).
            title: node.title ?? (untyped ? String(node.id) : undefined),
            ...(node.subtitle === undefined ? {} : { subtitle: node.subtitle }),
            ...(untyped && node.ports !== undefined ? { ports: node.ports } : {}),
            ...(untyped && node.accent !== undefined ? { accent: node.accent } : {}),
            ...(node.bodyHeight === undefined ? {} : { bodyHeight: node.bodyHeight }),
            ...(node.locked === undefined ? {} : { locked: node.locked }),
        };
    });

    const ids = new Set<string>();
    const connections: NodeConnection[] = (graph.connections as unknown[]).map((entry, index) => {
        const c = readConnection(entry, index);
        if (ids.has(c.id)) throw new GraphFormatError(`connection ${index} repeats the id “${c.id}”.`);
        ids.add(c.id);
        if (!known.has(c.from[0]) || !known.has(c.to[0])) {
            throw new GraphFormatError(
                `connection “${c.id}” refers to a node that is not in the document.`,
            );
        }
        return {
            id: c.id,
            source: c.from[0],
            sourcePort: c.from[1],
            target: c.to[0],
            targetPort: c.to[1],
        };
    });

    return { nodes, connections, states };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNodeId = (value: unknown): value is NodeId => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const optional = (value: unknown, check: (value: unknown) => boolean): boolean => value === undefined || check(value);
const isString = (value: unknown): boolean => typeof value === 'string';

function isPort(value: unknown): value is NodePort {
    return (
        isRecord(value) &&
        typeof value['id'] === 'string' &&
        (value['direction'] === 'in' || value['direction'] === 'out') &&
        typeof value['label'] === 'string'
    );
}

/** One stored node, checked field by field; throws naming the node and the field. */
function readNode(entry: unknown, index: number): SerializedNode {
    const fail = (what: string): never => {
        throw new GraphFormatError(`node ${index} ${what}.`);
    };
    if (!isRecord(entry)) return fail('is not an object');
    if (!isNodeId(entry['id'])) fail('has no string or numeric `id`');
    if (!isFiniteNumber(entry['x']) || !isFiniteNumber(entry['y'])) fail('needs numeric `x` and `y`');
    if (entry['type'] !== null && !optional(entry['type'], isString)) fail('has a `type` that is not a string');
    if (!optional(entry['width'], (w) => isFiniteNumber(w) && w > 0)) fail('has a `width` that is not a positive number');
    if (!optional(entry['title'], isString) || !optional(entry['subtitle'], isString) || !optional(entry['accent'], isString)) {
        fail('has a `title`, `subtitle` or `accent` that is not a string');
    }
    if (!optional(entry['bodyHeight'], (h) => isFiniteNumber(h) && h >= 0)) fail('has a `bodyHeight` that is not a number');
    if (!optional(entry['locked'], (l) => typeof l === 'boolean')) fail('has a `locked` that is not a boolean');
    if (!optional(entry['ports'], (p) => Array.isArray(p) && p.every(isPort))) fail('has `ports` that are not `{ id, direction, label }` ports');
    return entry as unknown as SerializedNode;
}

/** One stored connection, checked; throws naming the connection. */
function readConnection(entry: unknown, index: number): SerializedConnection {
    const isEnd = (end: unknown): boolean => Array.isArray(end) && end.length === 2 && isNodeId(end[0]) && typeof end[1] === 'string';
    if (!isRecord(entry) || typeof entry['id'] !== 'string' || !isEnd(entry['from']) || !isEnd(entry['to'])) {
        throw new GraphFormatError(`connection ${index} needs a string \`id\` and \`from\` / \`to\` pairs of [node, port].`);
    }
    return entry as unknown as SerializedConnection;
}

/**
 * The first node whose state will not survive a round trip, or `null`.
 *
 * The contract says state must be JSON-safe. Checking it in development and
 * naming the node turns a silent data loss — a `Map` quietly becoming `{}` on
 * reload — into an error the author can act on.
 *
 * ### Why this walks the value instead of comparing round trips
 *
 * The obvious check, `JSON.stringify(x) !== JSON.stringify(roundTrip(x))`,
 * does not work, and fails on the very case it most needs to catch:
 * `JSON.stringify(new Map([['a', 1]]))` is `'{}'`, and so is the stringified
 * round trip, so the two compare EQUAL and the Map sails through. Found by the
 * test for it, which is the only reason this comment exists.
 */
export function findUnserializableState(
    states: ReadonlyMap<NodeId, unknown>,
): { nodeId: NodeId; reason: string } | null {
    for (const [nodeId, state] of states) {
        if (state === undefined) continue;
        const reason = describeUnserializable(state, '', new Set());
        if (reason !== null) return { nodeId, reason };
    }
    return null;
}

/** Describes the first JSON-unsafe value found, with its path, or `null`. */
function describeUnserializable(value: unknown, path: string, seen: Set<object>): string | null {
    const where = path === '' ? 'state' : `state${path}`;
    if (value === null) return null;

    return typeof value === 'object'
        ? describeObject(value, path, where, seen)
        : describePrimitive(value, where);
}

function describePrimitive(value: unknown, where: string): string | null {
    switch (typeof value) {
        case 'string':
        case 'boolean':
            return null;
        case 'number':
            // NaN and Infinity are both written as `null`, which is silent loss.
            return Number.isFinite(value) ? null : `${where} is ${String(value)}, which JSON writes as null`;
        case 'bigint':
            return `${where} is a BigInt, which JSON cannot write`;
        case 'function':
            return `${where} is a function`;
        case 'symbol':
            return `${where} is a symbol`;
        default:
            return `${where} is ${typeof value}`;
    }
}

function describeObject(
    object: object,
    path: string,
    where: string,
    seen: Set<object>,
): string | null {
    // `seen` holds the objects on the path from the root to here, not every
    // object visited: one object reached twice (a shared value, which JSON
    // writes twice) is not a cycle. Angular never removed from it, so a shared
    // value was reported as circular.
    if (seen.has(object)) return `${where} is circular`;
    seen.add(object);
    try {
        return describeContainer(object, path, where, seen);
    } finally {
        seen.delete(object);
    }
}

function describeContainer(object: object, path: string, where: string, seen: Set<object>): string | null {
    if (Array.isArray(object)) return describeEntries(object.entries(), path, seen, true);

    // A plain object is the only other shape JSON preserves. A Date becomes a
    // string, a Map or Set becomes `{}`, and a class instance loses its
    // prototype — all of them silently.
    const prototype = Object.getPrototypeOf(object) as object | null;
    if (prototype !== Object.prototype && prototype !== null) {
        return `${where} is a ${object.constructor?.name ?? 'non-plain object'}, which JSON cannot round-trip`;
    }
    return describeEntries(Object.entries(object), path, seen, false);
}

function describeEntries(
    entries: Iterable<readonly [PropertyKey, unknown]>,
    path: string,
    seen: Set<object>,
    indexed: boolean,
): string | null {
    for (const [key, item] of entries) {
        const childPath = indexed ? `${path}[${String(key)}]` : `${path}.${String(key)}`;
        const found = describeUnserializable(item, childPath, seen);
        if (found !== null) return found;
    }
    return null;
}
