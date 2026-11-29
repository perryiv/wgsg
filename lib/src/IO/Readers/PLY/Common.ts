///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	The parts of reading a PLY file that do not depend on its format.
//
//	A PLY file has all the vertices, then the faces and edges, if any, which
//	select the vertices by index. The readers put the vertices into one big
//	array, then pass each face and edge to the builder below. The builder
//	splits the faces into triangles, and puts the triangles and the edges
//	(lines) into geometries of at most MeshBuilder.maxVerticesPerGeometry
//	vertices, each with its own copy of the vertices it uses. That keeps each
//	GPU buffer small. With up to PLY_MAX_VERTICES_FOR_16_BIT_INDICES vertices
//	the indices can be 16 bits, which halves their memory. More vertices per
//	geometry means fewer geometries to draw.
//
//	A file without faces or edges, like a point cloud, is drawn as points:
//	all of its vertices, in order. The lines and points are drawn without
//	lighting, like glTF's.
//
///////////////////////////////////////////////////////////////////////////////

import { DEVELOPER_BUILD } from "../../../Tools";
import { Color as ColorTool } from "../../../Math/Color";
import { FlatShading, PhongShading, SolidColor } from "../../../Shaders";
import { findElement, type IPlyElement, type IPlyHeader } from "./Header";
import type { IVector4 } from "../../../Types";
import {
	Arrays,
	ColorAttribute,
	Geometry,
	Group,
	Indexed,
	State,
	TwoSidedLight,
} from "../../../Scene";


///////////////////////////////////////////////////////////////////////////////
//
//	Constants.
//
///////////////////////////////////////////////////////////////////////////////

// The most vertices in one geometry that can use 16-bit indices.
export const PLY_MAX_VERTICES_FOR_16_BIT_INDICES = 65536;

// The default for the most vertices in one geometry. This many uses 32-bit
// indices, and makes few geometries.
export const PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY = ( 1024 * 1024 );


///////////////////////////////////////////////////////////////////////////////
//
//	Where the needed values are in the records of the file.
//
///////////////////////////////////////////////////////////////////////////////

export interface IPlyLayout
{
	vertex: IPlyElement;
	face: ( IPlyElement | null );
	edge: ( IPlyElement | null );

	// The positions of these properties in the vertex record.
	x: number;
	y: number;
	z: number;

	// The positions of nx, ny, and nz in the vertex record, or null if the
	// file does not have all three.
	normal: ( [ number, number, number ] | null );

	// The position of the list of vertex indices in the face record, or -1
	// if there are no faces.
	faceIndices: number;

	// The positions of vertex1 and vertex2 in the edge record, or null if
	// there are no edges.
	edgeVertices: ( [ number, number ] | null );
}


///////////////////////////////////////////////////////////////////////////////
/**
 * Find a property that is one number.
 * @param {IPlyElement} element The element.
 * @param {string} name The name of the property.
 * @returns {number} The position of the property, or -1 if there is none.
 */
///////////////////////////////////////////////////////////////////////////////

const findNumberProperty = ( element: Readonly<IPlyElement>, name: string ) : number =>
{
	const index = element.properties.findIndex ( ( p ) => ( name === p.name ) );
	if ( ( index >= 0 ) && ( "number" !== element.properties[index].kind ) )
	{
		throw new Error ( `PLY property '${name}' of element '${element.name}' should be a number, not a list` );
	}
	return index;
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Find where the needed values are in the records of the file.
 * @param {IPlyHeader} header The header of the file.
 * @returns {IPlyLayout} The layout.
 */
///////////////////////////////////////////////////////////////////////////////

export const getLayout = ( header: Readonly<IPlyHeader> ) : IPlyLayout =>
{
	// We need the vertices.
	const vertex = findElement ( header, "vertex" );
	if ( !vertex )
	{
		throw new Error ( "The PLY file has no 'vertex' element" );
	}

	// We need the points.
	const [ x, y, z ] = [ "x", "y", "z" ].map ( ( name ) =>
	{
		const index = findNumberProperty ( vertex, name );
		if ( index < 0 )
		{
			throw new Error ( `The PLY vertices have no '${name}' property` );
		}
		return index;
	} );

	// Use the normals only if all three are there.
	const [ nx, ny, nz ] = [ "nx", "ny", "nz" ].map ( ( name ) => findNumberProperty ( vertex, name ) );
	const normal: IPlyLayout["normal"] = ( ( ( nx >= 0 ) && ( ny >= 0 ) && ( nz >= 0 ) ) ? [ nx, ny, nz ] : null );

	// The faces, if there are any. They select vertices that were already
	// read, so they have to come after the vertices.
	const face = findElement ( header, "face" );
	let faceIndices = -1;
	if ( face )
	{
		if ( header.elements.indexOf ( face ) < header.elements.indexOf ( vertex ) )
		{
			throw new Error ( "The PLY faces come before the vertices, which is not supported" );
		}

		// Find the list of vertex indices. Files use either name.
		faceIndices = face.properties.findIndex ( ( p ) =>
			( ( "vertex_indices" === p.name ) || ( "vertex_index" === p.name ) ) );
		if ( faceIndices < 0 )
		{
			throw new Error ( "The PLY faces have no 'vertex_indices' property" );
		}
		const list = face.properties[faceIndices];
		if ( "list" !== list.kind )
		{
			throw new Error ( `PLY property '${list.name}' of element 'face' should be a list` );
		}
		if ( ( "float32" === list.itemType ) || ( "float64" === list.itemType ) )
		{
			throw new Error ( `PLY property '${list.name}' of element 'face' should be a list of integers` );
		}
	}

	// The edges, if there are any. Each is a line between two vertices, which
	// also have to come before.
	const edge = findElement ( header, "edge" );
	let edgeVertices: IPlyLayout["edgeVertices"] = null;
	if ( edge )
	{
		if ( header.elements.indexOf ( edge ) < header.elements.indexOf ( vertex ) )
		{
			throw new Error ( "The PLY edges come before the vertices, which is not supported" );
		}
		const [ vertex1, vertex2 ] = [ "vertex1", "vertex2" ].map ( ( name ) =>
		{
			const index = findNumberProperty ( edge, name );
			if ( index < 0 )
			{
				throw new Error ( `The PLY edges have no '${name}' property` );
			}
			const property = edge.properties[index];
			if ( ( "number" === property.kind ) && ( ( "float32" === property.type ) || ( "float64" === property.type ) ) )
			{
				throw new Error ( `PLY property '${name}' of element 'edge' should be an integer` );
			}
			return index;
		} );
		edgeVertices = [ vertex1, vertex2 ];
	}

	return { vertex, face, edge, x, y, z, normal, faceIndices, edgeVertices };
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Make a random color, which a developer build gives each geometry so that
 * they can be told apart.
 * @returns {IVector4} The color.
 */
///////////////////////////////////////////////////////////////////////////////

const makeRandomColor = () : IVector4 =>
{
	return ColorTool.makeRandomColor ( 0.2, 0.8 );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Puts triangles or lines into geometries of at most the most vertices, each
 * with its own copy of the vertices it uses. Its arrays are made when it's
 * made, so the builder below makes one only when the first face or edge
 * comes.
 */
///////////////////////////////////////////////////////////////////////////////

class Parts
{
	// What it makes, and the name of its element, for the error message.
	readonly #topology: ( "triangle-list" | "line-list" );
	readonly #name: string;

	// All the vertices in the file. The normals are null when they're not
	// there, or not needed.
	readonly #points: Float32Array;
	readonly #normals: ( Float32Array | null );
	readonly #numVertices: number;

	// The geometry being made. These arrays are reused for each one.
	readonly #maxVertices: number;
	readonly #localPoints: Float32Array;
	readonly #localNormals: ( Float32Array | null );
	readonly #localIndices: ( Uint16Array | Uint32Array );
	readonly #localToGlobal: Uint32Array;
	#numLocalVertices = 0;
	#numLocalIndices = 0;

	// For each vertex in the file, its index in the geometry being made, or
	// -1 if that geometry does not use it yet.
	readonly #globalToLocal: Int32Array;

	// Called with each geometry made.
	readonly #onGeometry: ( ( geom: Geometry ) => void );

	/**
	 * Construct the class.
	 * @class
	 * @param {object} input The input.
	 * @param {string} input.topology A triangle list or line list.
	 * @param {Float32Array} input.points All the points in the file.
	 * @param {Float32Array | null} input.normals All the normals in the file,
	 * or null to not use them.
	 * @param {number} input.maxVertices The most vertices in one geometry.
	 * @param {number} input.maxPrimitives The most triangles or lines in one
	 * geometry.
	 * @param {Function} input.onGeometry Called with each geometry made.
	 */
	constructor ( { topology, points, normals, maxVertices, maxPrimitives, onGeometry } : {
		topology: ( "triangle-list" | "line-list" ), points: Float32Array, normals: ( Float32Array | null ),
		maxVertices: number, maxPrimitives: number, onGeometry: ( ( geom: Geometry ) => void ) } )
	{
		const numVertices = ( points.length / 3 );
		const perPrimitive = ( ( "triangle-list" === topology ) ? 3 : 2 );
		this.#topology = topology;
		this.#name = ( ( "triangle-list" === topology ) ? "face" : "edge" );
		this.#points = points;
		this.#normals = normals;
		this.#numVertices = numVertices;
		this.#maxVertices = maxVertices;
		this.#localPoints = new Float32Array ( maxVertices * 3 );
		this.#localNormals = ( normals ? new Float32Array ( maxVertices * 3 ) : null );
		this.#localIndices = ( ( maxVertices <= PLY_MAX_VERTICES_FOR_16_BIT_INDICES ) ?
			new Uint16Array ( maxPrimitives * perPrimitive ) :
			new Uint32Array ( maxPrimitives * perPrimitive ) );
		this.#localToGlobal = new Uint32Array ( maxVertices );
		this.#globalToLocal = new Int32Array ( numVertices ).fill ( -1 );
		this.#onGeometry = onGeometry;
	}

	/**
	 * Throw if the index is not one of the vertices.
	 * @param {number} index The index.
	 */
	protected check ( index: number ) : void
	{
		const numVertices = this.#numVertices;
		if ( ( false === Number.isInteger ( index ) ) || ( index < 0 ) || ( index >= numVertices ) )
		{
			throw new Error ( `PLY ${this.#name} has vertex index ${index}, but there are ${numVertices} vertices` );
		}
	}

	/**
	 * Add a triangle.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 * @param {number} c The index of the third vertex.
	 */
	public addTriangle ( a: number, b: number, c: number ) : void
	{
		this.check ( a );
		this.check ( b );
		this.check ( c );

		// How many new vertices does this geometry need? Start a new geometry
		// if this one is full.
		const g2l = this.#globalToLocal;
		const needed =
			( ( g2l[a] < 0 ) ? 1 : 0 ) +
			( ( ( g2l[b] < 0 ) && ( b !== a ) ) ? 1 : 0 ) +
			( ( ( g2l[c] < 0 ) && ( c !== a ) && ( c !== b ) ) ? 1 : 0 );
		this.makeRoom ( needed, 3 );

		// Add the triangle.
		const indices = this.#localIndices;
		indices[this.#numLocalIndices++] = this.getLocalIndex ( a );
		indices[this.#numLocalIndices++] = this.getLocalIndex ( b );
		indices[this.#numLocalIndices++] = this.getLocalIndex ( c );
	}

	/**
	 * Add a line.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 */
	public addLine ( a: number, b: number ) : void
	{
		this.check ( a );
		this.check ( b );

		// How many new vertices does this geometry need? Start a new geometry
		// if this one is full.
		const g2l = this.#globalToLocal;
		const needed =
			( ( g2l[a] < 0 ) ? 1 : 0 ) +
			( ( ( g2l[b] < 0 ) && ( b !== a ) ) ? 1 : 0 );
		this.makeRoom ( needed, 2 );

		// Add the line.
		const indices = this.#localIndices;
		indices[this.#numLocalIndices++] = this.getLocalIndex ( a );
		indices[this.#numLocalIndices++] = this.getLocalIndex ( b );
	}

	/**
	 * Start a new geometry if this one does not have room for more.
	 * @param {number} vertices How many more vertices are needed.
	 * @param {number} indices How many more indices are needed.
	 */
	protected makeRoom ( vertices: number, indices: number ) : void
	{
		if (
			( ( this.#numLocalVertices + vertices ) > this.#maxVertices ) ||
			( ( this.#numLocalIndices + indices ) > this.#localIndices.length ) )
		{
			this.flush();
		}
	}

	/**
	 * Get the index of the vertex in the geometry being made. Add the vertex
	 * to the geometry if it is not there yet.
	 * @param {number} global The index of the vertex in the file.
	 * @returns {number} The index of the vertex in the geometry.
	 */
	protected getLocalIndex ( global: number ) : number
	{
		let local = this.#globalToLocal[global];
		if ( local >= 0 )
		{
			return local;
		}

		local = this.#numLocalVertices++;
		this.#globalToLocal[global] = local;
		this.#localToGlobal[local] = global;

		const from = global * 3;
		const to = local * 3;
		const points = this.#points;
		const localPoints = this.#localPoints;
		localPoints[to    ] = points[from    ];
		localPoints[to + 1] = points[from + 1];
		localPoints[to + 2] = points[from + 2];

		const normals = this.#normals;
		const localNormals = this.#localNormals;
		if ( normals && localNormals )
		{
			localNormals[to    ] = normals[from    ];
			localNormals[to + 1] = normals[from + 1];
			localNormals[to + 2] = normals[from + 2];
		}

		return local;
	}

	/**
	 * Make a geometry from the triangles or lines added since the last one,
	 * and get ready for the next one.
	 */
	public flush() : void
	{
		const numVertices = this.#numLocalVertices;
		const numIndices = this.#numLocalIndices;
		if ( numIndices <= 0 )
		{
			return;
		}

		// Copy the used part of the arrays, which we reuse for the next one.
		const points = this.#localPoints.slice ( 0, numVertices * 3 );
		const normals = this.#localNormals?.slice ( 0, numVertices * 3 );
		const indices = this.#localIndices.slice ( 0, numIndices );

		const primitives = new Indexed ( { topology: this.#topology, indices } );
		this.#onGeometry ( new Geometry ( { points, normals, primitives } ) );

		// Forget which vertices this geometry used.
		const g2l = this.#globalToLocal;
		const l2g = this.#localToGlobal;
		for ( let i = 0; i < numVertices; ++i )
		{
			g2l[l2g[i]] = -1;
		}
		this.#numLocalVertices = 0;
		this.#numLocalIndices = 0;
	}
}


///////////////////////////////////////////////////////////////////////////////
/**
 * Builds the scene from the vertices, faces, and edges. The reader fills in
 * the points and normals, then calls addFace() for each face and addEdge()
 * for each edge, then finish(). When there are no faces or edges, like in a
 * point cloud, all the vertices are drawn as points.
 */
///////////////////////////////////////////////////////////////////////////////

export class MeshBuilder
{
	// The setting for the most vertices in one geometry.
	static #maxVerticesPerGeometry = PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY;

	// All the vertices in the file, filled in by the reader.
	readonly #points: Float32Array;
	readonly #normals: ( Float32Array | null );
	readonly #numVertices: number;

	// The most vertices in one geometry, and triangles or lines.
	readonly #maxVertices: number;
	readonly #maxPrimitives: number;

	// The triangles and lines, made when the first one comes, and whether
	// the reader gave any faces or edges, even ones that can't be drawn.
	#triangles: ( Parts | null ) = null;
	#lines: ( Parts | null ) = null;
	#gotFacesOrEdges = false;

	// What we make.
	readonly #scene = new Group();
	readonly #hasNormals: boolean;
	readonly #state: ( State | null ); // Null when each geometry gets its own.
	readonly #unlitState: ( State | null ); // The same for lines and points.

	/**
	 * Construct the class.
	 * @class
	 * @param {object} input The input.
	 * @param {number} input.numVertices The number of vertices in the file.
	 * @param {boolean} input.hasNormals Whether the file has normals.
	 * @param {IVector4} [input.color] The color. The default is gray, or a
	 * random color for each geometry in a developer build.
	 * @param {number} [input.maxVertices] The most vertices in one geometry.
	 * The default is the maxVerticesPerGeometry setting.
	 */
	constructor ( { numVertices, hasNormals, color, maxVertices = MeshBuilder.#maxVerticesPerGeometry } :
		{ numVertices: number, hasNormals: boolean, color?: Readonly<IVector4>, maxVertices?: number } )
	{
		if ( ( false === Number.isSafeInteger ( numVertices ) ) || ( numVertices < 0 ) )
		{
			throw new Error ( `Invalid number of vertices: ${numVertices}` );
		}
		MeshBuilder.checkMaxVertices ( maxVertices );

		this.#numVertices = numVertices;
		this.#points = new Float32Array ( numVertices * 3 );
		this.#normals = ( hasNormals ? new Float32Array ( numVertices * 3 ) : null );

		// A geometry never needs more vertices than the file has. A closed mesh
		// has about twice as many triangles as vertices, and three times as
		// many edges, so room for four times as many means the vertices are
		// almost always what fills up first.
		this.#maxVertices = Math.min ( maxVertices, Math.max ( numVertices, 3 ) );
		this.#maxPrimitives = ( this.#maxVertices * 4 );

		// The geometries share one state of each kind, unless each gets its
		// own random color so that a developer can see them.
		this.#hasNormals = hasNormals;
		const shared = ( ( !color ) && DEVELOPER_BUILD ) ? null : ( color ?? [ 0.5, 0.5, 0.5, 1 ] );
		this.#state = ( shared ? this.makeState ( shared ) : null );
		this.#unlitState = ( shared ? this.makeUnlitState ( shared ) : null );
	}

	/**
	 * Make the state for the triangles. With normals in the file the
	 * triangles are smooth, otherwise each one is flat.
	 * @param {IVector4} color The color.
	 * @returns {State} The state.
	 */
	protected makeState ( color: Readonly<IVector4> ) : State
	{
		const state = ( this.#hasNormals ?
			PhongShading.makeState() :
			FlatShading.makeState() );
		state.addAttribute ( new ColorAttribute ( color ) );
		state.addAttribute ( new TwoSidedLight ( true ) );
		return state;
	}

	/**
	 * Make the state for the lines and points, which are drawn without
	 * lighting.
	 * @param {IVector4} color The color.
	 * @returns {State} The state.
	 */
	protected makeUnlitState ( color: Readonly<IVector4> ) : State
	{
		const state = SolidColor.makeState();
		state.addAttribute ( new ColorAttribute ( color ) );
		return state;
	}

	/**
	 * Get the most vertices in one geometry, for the builders made after this.
	 * @returns {number} The most vertices.
	 */
	public static get maxVerticesPerGeometry () : number
	{
		return MeshBuilder.#maxVerticesPerGeometry;
	}

	/**
	 * Set the most vertices in one geometry, for the builders made after
	 * this. Up to PLY_MAX_VERTICES_FOR_16_BIT_INDICES uses 16-bit indices, which take half the memory.
	 * More than that uses 32-bit indices, but makes fewer geometries, which
	 * means fewer draw calls.
	 * @param {number} maxVertices The most vertices, an integer of at least 3.
	 */
	public static set maxVerticesPerGeometry ( maxVertices: number )
	{
		MeshBuilder.checkMaxVertices ( maxVertices );
		MeshBuilder.#maxVerticesPerGeometry = maxVertices;
	}

	/**
	 * Throw if the most vertices in one geometry is not valid. It takes three
	 * to make a triangle.
	 * @param {number} maxVertices The most vertices.
	 */
	protected static checkMaxVertices ( maxVertices: number ) : void
	{
		if ( ( false === Number.isSafeInteger ( maxVertices ) ) || ( maxVertices < 3 ) )
		{
			throw new Error ( `The most vertices in one geometry has to be an integer of at least 3, not ${maxVertices}` );
		}
	}

	/**
	 * Get the array of all the points, for the reader to fill in.
	 * @returns {Float32Array} The points as [ x0, y0, z0, x1, y1, z1, ... ].
	 */
	public get points() : Float32Array
	{
		return this.#points;
	}

	/**
	 * Get the array of all the normals, for the reader to fill in.
	 * @returns {Float32Array | null} The normals, or null if there are none.
	 */
	public get normals() : ( Float32Array | null )
	{
		return this.#normals;
	}

	/**
	 * Add a face. Faces with more than three vertices are split into
	 * triangles that share the first vertex. Faces with fewer are ignored.
	 * @param {ArrayLike<number>} indices The indices of the face's vertices.
	 * @param {number} [count] How many of the indices to use.
	 */
	public addFace ( indices: ArrayLike<number>, count = indices.length ) : void
	{
		this.#gotFacesOrEdges = true;
		if ( count < 3 )
		{
			return;
		}
		const triangles = this.getTriangles();
		for ( let i = 2; i < count; ++i )
		{
			triangles.addTriangle ( indices[0], indices[i - 1], indices[i] );
		}
	}

	/**
	 * Add a triangle.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 * @param {number} c The index of the third vertex.
	 */
	public addTriangle ( a: number, b: number, c: number ) : void
	{
		this.#gotFacesOrEdges = true;
		this.getTriangles().addTriangle ( a, b, c );
	}

	/**
	 * Get the triangles, making them when the first one comes.
	 * @returns {Parts} The triangles.
	 */
	protected getTriangles () : Parts
	{
		this.#triangles ??= new Parts ( {
			topology: "triangle-list",
			points: this.#points,
			normals: this.#normals,
			maxVertices: this.#maxVertices,
			maxPrimitives: this.#maxPrimitives,
			onGeometry: ( geom ) => { this.addGeometry ( geom, this.#state ?? this.makeState ( makeRandomColor() ) ); },
		} );
		return this.#triangles;
	}

	/**
	 * Add an edge, a line between two vertices.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 */
	public addEdge ( a: number, b: number ) : void
	{
		this.#gotFacesOrEdges = true;
		this.#lines ??= new Parts ( {
			topology: "line-list",
			points: this.#points,
			normals: null, // Lines are drawn without lighting.
			maxVertices: this.#maxVertices,
			maxPrimitives: this.#maxPrimitives,
			onGeometry: ( geom ) => { this.addGeometry ( geom, this.#unlitState ?? this.makeUnlitState ( makeRandomColor() ) ); },
		} );
		this.#lines.addLine ( a, b );
	}

	/**
	 * Add a geometry to the scene.
	 * @param {Geometry} geom The geometry.
	 * @param {State} state Its state.
	 */
	protected addGeometry ( geom: Geometry, state: State ) : void
	{
		geom.state = state;
		void geom.box; // Calculate the bounds now, to speed things up later.
		this.#scene.addChild ( geom );
	}

	/**
	 * Add all the vertices as points, in geometries of at most the most
	 * vertices. When they fit in one, it uses the array of all the points,
	 * without a copy.
	 */
	protected addPoints() : void
	{
		const numVertices = this.#numVertices;
		const maxVertices = this.#maxVertices;
		for ( let first = 0; first < numVertices; first += maxVertices )
		{
			const count = Math.min ( maxVertices, ( numVertices - first ) );
			const points = ( ( count === numVertices ) ? this.#points :
				this.#points.slice ( first * 3, ( first + count ) * 3 ) );
			const primitives = new Arrays ( { topology: "point-list", first: 0, count } );
			this.addGeometry ( new Geometry ( { points, primitives } ), this.#unlitState ?? this.makeUnlitState ( makeRandomColor() ) );
		}
	}

	/**
	 * Make the last geometries and return the scene. When there were no
	 * faces or edges, all the vertices are drawn as points.
	 * @returns {Group} The scene, with one geometry for each part.
	 */
	public finish() : Group
	{
		this.#triangles?.flush();
		this.#lines?.flush();
		if ( !this.#gotFacesOrEdges )
		{
			this.addPoints();
		}
		void this.#scene.bounds; // Calculate the bounds now, to speed things up later.
		return this.#scene;
	}
}

