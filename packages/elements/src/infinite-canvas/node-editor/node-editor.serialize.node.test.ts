// RT-10 of `specs/node-editor-runtime-spec.md` — the versioned JSON format.
import { describe, it, expect } from 'vitest';
import {
    GraphFormatError,
    deserializeGraph,
    findUnserializableState,
    serializeGraph,
} from './node-editor.serialize.js';
import { NODE_DEFAULT_WIDTH } from './node-editor.layout.js';
import type { EditorNode, NodeConnection } from './node-editor.types.js';

const NODES: EditorNode[] = [
    { id: 't1', type: 'text-input', x: 10, y: 20, width: 190, height: 88, title: 'Text input' },
    { id: 'b1', type: 'browser', x: 300, y: 20, width: 240, height: 88, title: 'Browser' },
];

const CONNECTIONS: NodeConnection[] = [
    { id: 'c1', source: 't1', sourcePort: 'text', target: 'b1', targetPort: 'url' },
];

const STATES = new Map<string, unknown>([['t1', { value: 'example.com' }]]);

describe('the document shape', () => {
    it('writes an endpoint as a [node, port] pair', () => {
        const document = serializeGraph(NODES, CONNECTIONS);
        expect(document.connections[0].from).toEqual(['t1', 'text']);
        expect(document.connections[0].to).toEqual(['b1', 'url']);
    });

    /**
     * Height is DERIVED from the port count. Storing it would let a document
     * disagree with the card it describes, which puts every port anchor — and
     * therefore every edge endpoint — in the wrong place on load.
     */
    it('never writes height', () => {
        const document = serializeGraph(NODES, CONNECTIONS);
        expect(document.nodes[0]).not.toHaveProperty('height');
    });

    it('omits state entirely when a node has none', () => {
        const document = serializeGraph(NODES, CONNECTIONS);
        expect(document.nodes[1]).not.toHaveProperty('state');
    });
});

describe('round trip', () => {
    it('preserves nodes, connections and state through JSON', () => {
        const text = JSON.stringify(serializeGraph(NODES, CONNECTIONS, STATES));
        const back = deserializeGraph(JSON.parse(text));

        expect(back.nodes.map(n => n.id)).toEqual(['t1', 'b1']);
        expect(back.nodes[0]).toMatchObject({ type: 'text-input', x: 10, y: 20, width: 190 });
        expect(back.connections).toEqual(CONNECTIONS);
        expect(back.states.get('t1')).toEqual({ value: 'example.com' });
    });

    it('rebuilds height as 0, for the editor to derive', () => {
        const back = deserializeGraph(serializeGraph(NODES, CONNECTIONS));
        expect(back.nodes[0].height).toBe(0);
    });

    it('is stable — serialising a round-tripped graph gives the same document', () => {
        const first = serializeGraph(NODES, CONNECTIONS, STATES);
        const back = deserializeGraph(first);
        const second = serializeGraph(back.nodes, back.connections, back.states);
        expect(second).toEqual(first);
    });

    it('preserves connection ORDER, which decides what a collect port receives', () => {
        const many: NodeConnection[] = [
            { id: 'x', source: 't1', sourcePort: 'text', target: 'b1', targetPort: 'items' },
            { id: 'y', source: 'b1', sourcePort: 'out', target: 'b1', targetPort: 'items' },
        ];
        const back = deserializeGraph(serializeGraph(NODES, many));
        expect(back.connections.map(c => c.id)).toEqual(['x', 'y']);
    });
});

describe('a document is data from disk, so it is validated', () => {
    it('rejects a non-object', () => {
        expect(() => deserializeGraph(null)).toThrow(GraphFormatError);
        expect(() => deserializeGraph('nope')).toThrow(GraphFormatError);
    });

    it('rejects a document with no version', () => {
        expect(() => deserializeGraph({ nodes: [], connections: [] }))
            .toThrow(/no version/);
    });

    it('rejects a document from a newer build, naming both versions', () => {
        expect(() => deserializeGraph({ version: 99, nodes: [], connections: [] }))
            .toThrow(/version 99/);
    });

    it('rejects missing arrays', () => {
        expect(() => deserializeGraph({ version: 1, nodes: [] }))
            .toThrow(/nodes.*connections/);
    });

    it('rejects a connection pointing at a node that is not there, naming it', () => {
        expect(() => deserializeGraph({
            version: 1,
            nodes: [{ id: 'a', x: 0, y: 0 }],
            connections: [{ id: 'dangling', from: ['a', 'out'], to: ['ghost', 'in'] }],
        })).toThrow(/dangling/);
    });

    it('falls back to a sensible width and title', () => {
        const back = deserializeGraph({
            version: 1, nodes: [{ id: 'bare', x: 0, y: 0 }], connections: [],
        });
        expect(back.nodes[0].width).toBeGreaterThan(0);
        expect(back.nodes[0].title).toBe('bare');
    });
});

describe('state must survive the round trip', () => {
    /**
     * The failure this exists to prevent is silent: a Map becomes `{}` on
     * reload and the node comes back empty with no error anywhere.
     */
    it('names the node whose state would be lost', () => {
        const found = findUnserializableState(new Map([['t1', new Map([['a', 1]])]]));
        expect(found?.nodeId).toBe('t1');
    });

    it('passes plain JSON-safe state', () => {
        expect(findUnserializableState(STATES)).toBeNull();
    });

    it('reports a circular structure rather than throwing', () => {
        const circular: Record<string, unknown> = {};
        circular['self'] = circular;
        expect(findUnserializableState(new Map([['n', circular]]))?.nodeId).toBe('n');
    });

    it('ignores nodes with no state at all', () => {
        expect(findUnserializableState(new Map([['n', undefined]]))).toBeNull();
    });
});

/*
 * Three fixes over Angular (docs/infinite-canvas-wave-2-spec.md, section 4; port doc A.5 bugs 1-3). Each case fails on the Angular code.
 */
describe('deviations from Angular', () => {
    it('leaves a typed node without a title untitled, so its type label still names it after a round trip', () => {
        const typed: EditorNode[] = [{ id: 'std-add-1', type: 'std-add', x: 0, y: 0, width: 180, height: 0 }];
        const back = deserializeGraph(JSON.parse(JSON.stringify(serializeGraph(typed, []))));
        expect(back.nodes[0]!.title).toBeUndefined();
        // An untyped node has nothing else to be called, so it still falls back to its id (the Angular case above).
        expect(deserializeGraph({ version: 1, nodes: [{ id: 7, x: 0, y: 0 }], connections: [] }).nodes[0]!.title).toBe('7');
    });

    it('reads `"type": null` as untyped, so the node still gets its id as title', () => {
        const back = deserializeGraph({ version: 1, nodes: [{ id: 'n1', type: null, x: 0, y: 0 }], connections: [] });
        expect(back.nodes[0]!.type).toBeUndefined();
        expect(back.nodes[0]!.title).toBe('n1');
    });

    it('gives a node loaded without a width the width a new node gets', () => {
        const back = deserializeGraph({ version: 1, nodes: [{ id: 'bare', x: 0, y: 0 }], connections: [] });
        expect(back.nodes[0]!.width).toBe(NODE_DEFAULT_WIDTH);
    });

    it('does not take one value reached twice for a cycle', () => {
        const shared = { label: 'x' };
        expect(findUnserializableState(new Map([['n', { a: shared, b: shared, list: [shared, shared] }]]))).toBeNull();
    });

    it('still finds a cycle through an array, and names where it closes', () => {
        const list: unknown[] = [];
        list.push({ back: list });
        expect(findUnserializableState(new Map([['n', { list }]]))).toEqual({ nodeId: 'n', reason: 'state.list[0].back is circular' });
    });
});

describe('a structural graph survives the round trip (deviation: Angular drops ports)', () => {
    const PORTS_A = [{ id: 'o', direction: 'out' as const, label: 'O' }];
    const PORTS_B = [{ id: 'i', direction: 'in' as const, label: 'I', multiple: true }];
    const STRUCTURAL: EditorNode[] = [
        { id: 'a', x: 0, y: 0, width: 180, height: 0, title: 'A', subtitle: 'sub', accent: '#f00', ports: PORTS_A, locked: true },
        { id: 'b', x: 300, y: 0, width: 180, height: 0, title: 'B', ports: PORTS_B, bodyHeight: 40 },
    ];
    const WIRE: NodeConnection[] = [{ id: 'w', source: 'a', sourcePort: 'o', target: 'b', targetPort: 'i' }];

    it('keeps the ports, accent, subtitle, body height and lock of an untyped node', () => {
        const back = deserializeGraph(JSON.parse(JSON.stringify(serializeGraph(STRUCTURAL, WIRE))));
        expect(back.nodes[0]).toMatchObject({ ports: PORTS_A, accent: '#f00', subtitle: 'sub', locked: true });
        expect(back.nodes[1]).toMatchObject({ ports: PORTS_B, bodyHeight: 40 });
        expect(back.connections).toEqual(WIRE);
    });

    it('writes no ports or accent for a typed node: its definition owns them', () => {
        const typed: EditorNode = { id: 't', type: 'x', x: 0, y: 0, width: 180, height: 0, ports: PORTS_A, accent: '#0f0' };
        const written = serializeGraph([typed], []).nodes[0]!;
        expect(written).not.toHaveProperty('ports');
        expect(written).not.toHaveProperty('accent');
    });
});

describe('each entry is validated, not only the envelope (deviation: Angular throws TypeErrors or passes bad geometry)', () => {
    const doc = (nodes: unknown[], connections: unknown[] = []) => ({ version: 1, nodes, connections });

    it.each([
        ['a null node', doc([null]), /node 0 is not an object/],
        ['a node without an id', doc([{ x: 0, y: 0 }]), /node 0 has no string or numeric `id`/],
        ['a node without coordinates', doc([{ id: 'a' }]), /node 0 needs numeric `x` and `y`/],
        ['a node with a string x', doc([{ id: 'a', x: 'oops', y: 0 }]), /numeric `x` and `y`/],
        ['a repeated node id', doc([{ id: 'a', x: 0, y: 0 }, { id: 'a', x: 1, y: 1 }]), /node 1 repeats the id “a”/],
        ['a zero width', doc([{ id: 'a', x: 0, y: 0, width: 0 }]), /`width`/],
        ['malformed ports', doc([{ id: 'a', x: 0, y: 0, ports: [{ id: 'p' }] }]), /`ports`/],
        ['a connection without from', doc([{ id: 'a', x: 0, y: 0 }], [{ id: 'c', to: ['a', 'p'] }]), /connection 0 needs/],
        ['a connection that is null', doc([], [null]), /connection 0 needs/],
    ])('rejects %s with a GraphFormatError naming it', (_name, input, message) => {
        expect(() => deserializeGraph(input)).toThrow(GraphFormatError);
        expect(() => deserializeGraph(input)).toThrow(message);
    });

    it('still accepts numeric ids, a null type and every optional field left out', () => {
        const back = deserializeGraph(doc([{ id: 1, type: null, x: 0, y: 0 }, { id: 2, x: 5, y: 5 }], [{ id: 'c', from: [1, 'o'], to: [2, 'i'] }]));
        expect(back.nodes.map((n) => n.id)).toEqual([1, 2]);
        expect(back.connections[0]).toMatchObject({ source: 1, target: 2 });
    });

    // `connectionId` can give two connections one id (node `1` and `'1'`), and the editor saves what it made: never refuse to reopen it.
    it('loads connections that share an id', () => {
        const back = deserializeGraph(doc([{ id: 'a', x: 0, y: 0 }], [{ id: 'c', from: ['a', 'o'], to: ['a', 'i'] }, { id: 'c', from: ['a', 'o'], to: ['a', 'j'] }]));
        expect(back.connections).toHaveLength(2);
    });
});
