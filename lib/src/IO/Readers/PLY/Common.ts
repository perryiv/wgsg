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
//	GPU buffer small. A geometry that uses up to
//	PLY_MAX_VERTICES_FOR_16_BIT_INDICES vertices has 16-bit indices, which
//	halves their memory. More vertices per geometry means fewer geometries
//	to draw.
//
//	A file without faces or edges, like a point cloud, is drawn as points:
//	all of its vertices, in order. The lines and points are drawn without
//	lighting, like glTF's.
//
//	The vertex colors (red, green, and blue, or diffuse_red, diffuse_green,
//	and diffuse_blue) are used when all three are there. Integers go from 0
//	to the largest of their type, like 255 for uchar, and floats from 0 to
//	1. They're taken to be sRGB, like the colors in images, and are made
//	linear for the shaders. Faces and edges can have colors too, with the
//	same names, and a face's or edge's color wins over its vertices' colors.
//	Faces that share a vertex can have different colors, so a geometry gets
//	a copy of the vertex for each color it's used with. The geometries with
//	colors are white, so that the colors are drawn as they are. The alpha is
//	not read.
//
///////////////////////////////////////////////////////////////////////////////

import { DEVELOPER_BUILD } from "../../../Tools";
import { makeIndices, shrinkIndices } from "../../../Algorithms/Indices";
import { Color as ColorTool } from "../../../Math/Color";
import { FlatShading, PhongShading, SolidColor } from "../../../Shaders";
import { findElement, type IPlyElement, type IPlyHeader, type IPlyNumberType } from "./Header";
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

	// The positions of the red, green, and blue in the vertex record, or null
	// if the file does not have all three.
	color: ( [ number, number, number ] | null );

	// The position of the list of vertex indices in the face record, or -1
	// if there are no faces.
	faceIndices: number;

	// The positions of the red, green, and blue in the face record, or null
	// if there are no faces, or they do not have all three.
	faceColor: ( [ number, number, number ] | null );

	// The positions of vertex1 and vertex2 in the edge record, or null if
	// there are no edges.
	edgeVertices: ( [ number, number ] | null );

	// The positions of the red, green, and blue in the edge record, or null
	// if there are no edges, or they do not have all three.
	edgeColor: ( [ number, number, number ] | null );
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
 * Find the color properties. They're used only if all three are there.
 * Files use either set of names.
 * @param {IPlyElement} element The element.
 * @returns {[number, number, number] | null} The positions of the red,
 * green, and blue, or null if the element does not have all three.
 */
///////////////////////////////////////////////////////////////////////////////

const findColor = ( element: Readonly<IPlyElement> ) : ( [ number, number, number ] | null ) =>
{
	for ( const prefix of [ "", "diffuse_" ] )
	{
		const [ r, g, b ] = [ "red", "green", "blue" ].map ( ( name ) => findNumberProperty ( element, prefix + name ) );
		if ( ( r >= 0 ) && ( g >= 0 ) && ( b >= 0 ) )
		{
			return [ r, g, b ];
		}
	}
	return null;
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

	// The colors, if there are any.
	const color = findColor ( vertex );

	// The faces, if there are any. They select vertices that were already
	// read, so they have to come after the vertices.
	const face = findElement ( header, "face" );
	let faceIndices = -1;
	let faceColor: IPlyLayout["faceColor"] = null;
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
		faceColor = findColor ( face );
	}

	// The edges, if there are any. Each is a line between two vertices, which
	// also have to come before.
	const edge = findElement ( header, "edge" );
	let edgeVertices: IPlyLayout["edgeVertices"] = null;
	let edgeColor: IPlyLayout["edgeColor"] = null;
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
		edgeColor = findColor ( edge );
	}

	return { vertex, face, edge, x, y, z, normal, color, faceIndices, faceColor, edgeVertices, edgeColor };
};


///////////////////////////////////////////////////////////////////////////////
//
//	Color conversion.
//
///////////////////////////////////////////////////////////////////////////////

// The types of the red, green, and blue properties.
export type IPlyColorTypes = [ IPlyNumberType, IPlyNumberType, IPlyNumberType ];

// Turns a color value from the file into a linear value from 0 to 1.
type IColorConverter = ( value: number ) => number;

// The converters for the red, green, and blue.
type IColorConverters = [ IColorConverter, IColorConverter, IColorConverter ];

// The elements that can have colors.
export type IPlyColoredElement = ( "vertex" | "face" | "edge" );

// The largest value of each type of number, which is full color.
const FULL_COLOR: Record < IPlyNumberType, number > = {
	int8: 127, uint8: 255,
	int16: 32767, uint16: 65535,
	int32: 2147483647, uint32: 4294967295,
	float32: 1, float64: 1,
};

// The linear value of each 8-bit sRGB value. Most files have 8-bit colors,
// and looking them up is faster than converting each one.
let linearBytes: ( Float32Array | null ) = null;


///////////////////////////////////////////////////////////////////////////////
/**
 * Get the types of the color properties, for the builder.
 * @param {IPlyLayout} layout The layout.
 * @param {IPlyColoredElement} [which] Whose colors: the vertices' (the
 * default), the faces', or the edges'.
 * @returns {IPlyColorTypes | null} The types of the red, green, and blue,
 * or null if there are no colors.
 */
///////////////////////////////////////////////////////////////////////////////

export const getColorTypes = ( layout: Readonly<IPlyLayout>, which: IPlyColoredElement = "vertex" ) : ( IPlyColorTypes | null ) =>
{
	const [ element, color ] = (
		( "face" === which ) ? [ layout.face, layout.faceColor ] :
		( "edge" === which ) ? [ layout.edge, layout.edgeColor ] :
		[ layout.vertex, layout.color ] );
	if ( ( !element ) || ( !color ) )
	{
		return null;
	}
	const [ r, g, b ] = color.map ( ( i ) =>
	{
		const property = element.properties[i];
		if ( "number" !== property.kind )
		{
			throw new Error ( "Internal error, a color property is a list" );
		}
		return property.type;
	} );
	return [ r, g, b ];
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Make the function that converts color values of the type to linear.
 * Values out of range are clamped.
 * @param {IPlyNumberType} type The type of number.
 * @returns {IColorConverter} The function.
 */
///////////////////////////////////////////////////////////////////////////////

const makeColorConverter = ( type: IPlyNumberType ) : IColorConverter =>
{
	if ( "uint8" === type )
	{
		linearBytes ??= Float32Array.from ( { length: 256 }, ( _, i ) => ColorTool.sRGBToLinear ( i / 255 ) );
		const table = linearBytes;
		return ( value: number ) => table[Math.min ( Math.max ( Math.round ( value ), 0 ), 255 )];
	}

	const full = FULL_COLOR[type];
	return ( value: number ) => ColorTool.sRGBToLinear ( Math.min ( Math.max ( ( value / full ), 0 ), 1 ) );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Make the functions that convert the red, green, and blue to linear.
 * @param {IPlyColorTypes | null} types The types, or null if there are no
 * colors.
 * @returns {IColorConverters | null} The functions, or null if there are no
 * colors.
 */
///////////////////////////////////////////////////////////////////////////////

const makeColorConverters = ( types: ( Readonly<IPlyColorTypes> | null ) ) : ( IColorConverters | null ) =>
{
	return ( types ? [
		makeColorConverter ( types[0] ),
		makeColorConverter ( types[1] ),
		makeColorConverter ( types[2] ),
	] : null );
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
 *
 * The colors come from the vertices, or from each triangle or line. With
 * the latter, a vertex used with two colors needs two copies in the
 * geometry. Each copy keeps its color, and the vertex is shared by the
 * triangles or lines with that same color. A vertex's last copy is the one
 * that is reused, so a vertex in an area of one color has one copy there.
 */
///////////////////////////////////////////////////////////////////////////////

class Parts
{
	// What it makes, and the name of its element, for the error message.
	readonly #topology: ( "triangle-list" | "line-list" );
	readonly #name: string;

	// All the vertices in the file. The normals and colors are null when
	// they're not there, or not needed. The colors are null when each
	// triangle or line has its own.
	readonly #points: Float32Array;
	readonly #normals: ( Float32Array | null );
	readonly #colors: ( Float32Array | null );
	readonly #numVertices: number;

	// The geometry being made. These arrays are reused for each one.
	readonly #maxVertices: number;
	readonly #localPoints: Float32Array;
	readonly #localNormals: ( Float32Array | null );
	readonly #localColors: ( Float32Array | null );
	readonly #localIndices: ( Uint16Array | Uint32Array );
	readonly #localToGlobal: Uint32Array;
	#numLocalVertices = 0;
	#numLocalIndices = 0;

	// For each vertex in the file, the index of its last copy in the
	// geometry being made, or -1 if that geometry does not use it yet.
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
	 * @param {Float32Array | null} input.colors All the colors in the file,
	 * four for each vertex, or null if there are none, or if each triangle
	 * or line has its own.
	 * @param {boolean} input.ownColors Whether each triangle or line has its
	 * own color.
	 * @param {number} input.maxVertices The most vertices in one geometry.
	 * @param {number} input.maxPrimitives The most triangles or lines in one
	 * geometry.
	 * @param {Function} input.onGeometry Called with each geometry made.
	 */
	constructor ( { topology, points, normals, colors, ownColors, maxVertices, maxPrimitives, onGeometry } : {
		topology: ( "triangle-list" | "line-list" ), points: Float32Array, normals: ( Float32Array | null ),
		colors: ( Float32Array | null ), ownColors: boolean, maxVertices: number, maxPrimitives: number,
		onGeometry: ( ( geom: Geometry ) => void ) } )
	{
		if ( colors && ownColors )
		{
			throw new Error ( "Internal error, the colors come from the vertices or from each part, not both" );
		}
		const numVertices = ( points.length / 3 );
		const perPrimitive = ( ( "triangle-list" === topology ) ? 3 : 2 );
		this.#topology = topology;
		this.#name = ( ( "triangle-list" === topology ) ? "face" : "edge" );
		this.#points = points;
		this.#normals = normals;
		this.#colors = colors;
		this.#numVertices = numVertices;
		this.#maxVertices = maxVertices;
		this.#localPoints = new Float32Array ( maxVertices * 3 );
		this.#localNormals = ( normals ? new Float32Array ( maxVertices * 3 ) : null );
		this.#localColors = ( ( colors || ownColors ) ? new Float32Array ( maxVertices * 4 ) : null );
		this.#localIndices = makeIndices ( maxPrimitives * perPrimitive, maxVertices - 1 );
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
	 * @param {Float32Array | null} color The triangle's linear color, or null
	 * to use the vertices' colors. It's copied.
	 */
	public addTriangle ( a: number, b: number, c: number, color: ( Readonly<Float32Array> | null ) ) : void
	{
		this.check ( a );
		this.check ( b );
		this.check ( c );

		// How many new vertices does this geometry need? Start a new geometry
		// if this one is full. A vertex used twice by the triangle is one.
		const needed =
			( this.needsVertex ( a, color ) ? 1 : 0 ) +
			( ( ( b !== a ) && this.needsVertex ( b, color ) ) ? 1 : 0 ) +
			( ( ( c !== a ) && ( c !== b ) && this.needsVertex ( c, color ) ) ? 1 : 0 );
		this.makeRoom ( needed, 3 );

		// Add the triangle.
		const indices = this.#localIndices;
		indices[this.#numLocalIndices++] = this.getLocalIndex ( a, color );
		indices[this.#numLocalIndices++] = this.getLocalIndex ( b, color );
		indices[this.#numLocalIndices++] = this.getLocalIndex ( c, color );
	}

	/**
	 * Add a line.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 * @param {Float32Array | null} color The line's linear color, or null to
	 * use the vertices' colors. It's copied.
	 */
	public addLine ( a: number, b: number, color: ( Readonly<Float32Array> | null ) ) : void
	{
		this.check ( a );
		this.check ( b );

		// How many new vertices does this geometry need? Start a new geometry
		// if this one is full.
		const needed =
			( this.needsVertex ( a, color ) ? 1 : 0 ) +
			( ( ( b !== a ) && this.needsVertex ( b, color ) ) ? 1 : 0 );
		this.makeRoom ( needed, 2 );

		// Add the line.
		const indices = this.#localIndices;
		indices[this.#numLocalIndices++] = this.getLocalIndex ( a, color );
		indices[this.#numLocalIndices++] = this.getLocalIndex ( b, color );
	}

	/**
	 * Does the geometry being made need a new vertex for this one? It does
	 * if it has no copy of the vertex yet, or if the last copy has another
	 * color.
	 * @param {number} global The index of the vertex in the file.
	 * @param {Float32Array | null} color The color it's used with, or null
	 * for its own color.
	 * @returns {boolean} Whether a new vertex is needed.
	 */
	protected needsVertex ( global: number, color: ( Readonly<Float32Array> | null ) ) : boolean
	{
		const local = this.#globalToLocal[global];
		if ( local < 0 )
		{
			return true;
		}
		return ( ( null !== color ) && ( false === this.hasColor ( local, color ) ) );
	}

	/**
	 * Does the vertex in the geometry being made have the color?
	 * @param {number} local The index of the vertex in the geometry.
	 * @param {Float32Array} color The color.
	 * @returns {boolean} Whether it has the color. Always true when the
	 * geometry has no colors.
	 */
	protected hasColor ( local: number, color: Readonly<Float32Array> ) : boolean
	{
		const localColors = this.#localColors;
		if ( !localColors )
		{
			return true;
		}
		const i = local * 4;
		return (
			( localColors[i    ] === color[0] ) &&
			( localColors[i + 1] === color[1] ) &&
			( localColors[i + 2] === color[2] ) &&
			( localColors[i + 3] === color[3] ) );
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
	 * Get the index of the vertex in the geometry being made. Add a copy of
	 * the vertex to the geometry if it is not there yet, or if its last copy
	 * has another color.
	 * @param {number} global The index of the vertex in the file.
	 * @param {Float32Array | null} color The color it's used with, or null
	 * for its own color.
	 * @returns {number} The index of the vertex in the geometry.
	 */
	protected getLocalIndex ( global: number, color: ( Readonly<Float32Array> | null ) ) : number
	{
		let local = this.#globalToLocal[global];
		if ( ( local >= 0 ) && ( ( null === color ) || this.hasColor ( local, color ) ) )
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

		// The color is the one given, or the vertex's, or white when neither
		// is there.
		const localColors = this.#localColors;
		if ( localColors )
		{
			const to4 = local * 4;
			const from = ( color ?? this.#colors );
			const from4 = ( color ? 0 : ( global * 4 ) );
			if ( from )
			{
				localColors[to4    ] = from[from4    ];
				localColors[to4 + 1] = from[from4 + 1];
				localColors[to4 + 2] = from[from4 + 2];
				localColors[to4 + 3] = from[from4 + 3];
			}
			else
			{
				localColors.fill ( 1, to4, to4 + 4 );
			}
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
		const colors = this.#localColors?.slice ( 0, numVertices * 4 );

		// The indices are 16 bits when the vertices this geometry used fit,
		// even if it had room for more. No index is past the last vertex, so
		// there's no need to look for the largest. Indices that can't shrink
		// are part of the reused array, so they're copied.
		const used = this.#localIndices.subarray ( 0, numIndices );
		const shrunk = shrinkIndices ( used, numVertices - 1 );
		const indices = ( ( shrunk === used ) ? used.slice() : shrunk );

		const primitives = new Indexed ( { topology: this.#topology, indices } );
		this.#onGeometry ( new Geometry ( { points, normals, colors, primitives } ) );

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
 * the points and normals, and calls setColor() for each vertex if there are
 * colors, then calls addFace() for each face and addEdge() for each edge,
 * with their colors if they have them, then finish(). When there are no
 * faces or edges, like in a point cloud, all the vertices are drawn as
 * points.
 */
///////////////////////////////////////////////////////////////////////////////

export class MeshBuilder
{
	// The setting for the most vertices in one geometry.
	static #maxVerticesPerGeometry = PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY;

	// All the vertices in the file, filled in by the reader.
	readonly #points: Float32Array;
	readonly #normals: ( Float32Array | null );
	readonly #colors: ( Float32Array | null );
	readonly #numVertices: number;

	// Turn the file's red, green, and blue of the vertices, faces, and edges
	// into linear values.
	readonly #colorConverters: ( IColorConverters | null );
	readonly #faceColorConverters: ( IColorConverters | null );
	readonly #edgeColorConverters: ( IColorConverters | null );

	// The linear color of the face or edge being added. Reused for each one.
	readonly #partColor = new Float32Array ( [ 1, 1, 1, 1 ] );

	// The most vertices in one geometry, and triangles or lines. The first
	// is for when the vertices are not copied, and the second for when the
	// faces or edges have their own colors.
	readonly #maxVertices: number;
	readonly #maxVerticesWithCopies: number;
	readonly #maxPrimitives: number;

	// The triangles and lines, made when the first one comes, and whether
	// the reader gave any faces or edges, even ones that can't be drawn.
	#triangles: ( Parts | null ) = null;
	#lines: ( Parts | null ) = null;
	#gotFacesOrEdges = false;

	// What we make. The states are null when each geometry gets its own.
	readonly #scene = new Group();
	readonly #hasNormals: boolean;
	readonly #triangleState: ( State | null );
	readonly #lineState: ( State | null );
	readonly #pointState: ( State | null );

	/**
	 * Construct the class.
	 * @class
	 * @param {object} input The input.
	 * @param {number} input.numVertices The number of vertices in the file.
	 * @param {boolean} input.hasNormals Whether the file has normals.
	 * @param {IPlyColorTypes | null} [input.colorTypes] The types of the
	 * vertices' red, green, and blue, or null if there are no colors.
	 * @param {IPlyColorTypes | null} [input.faceColorTypes] The same for the
	 * faces. Their colors win over the vertices'.
	 * @param {IPlyColorTypes | null} [input.edgeColorTypes] The same for the
	 * edges. Their colors win over the vertices'.
	 * @param {IVector4} [input.color] The color. The default is white for
	 * what has colors, so that they're drawn as they are. Without them, it's
	 * gray, or a random color for each geometry in a developer build.
	 * @param {number} [input.maxVertices] The most vertices in one geometry.
	 * The default is the maxVerticesPerGeometry setting.
	 */
	constructor ( { numVertices, hasNormals, colorTypes = null, faceColorTypes = null, edgeColorTypes = null, color,
		maxVertices = MeshBuilder.#maxVerticesPerGeometry } :
		{ numVertices: number, hasNormals: boolean, colorTypes?: ( Readonly<IPlyColorTypes> | null ),
			faceColorTypes?: ( Readonly<IPlyColorTypes> | null ), edgeColorTypes?: ( Readonly<IPlyColorTypes> | null ),
			color?: Readonly<IVector4>, maxVertices?: number } )
	{
		if ( ( false === Number.isSafeInteger ( numVertices ) ) || ( numVertices < 0 ) )
		{
			throw new Error ( `Invalid number of vertices: ${numVertices}` );
		}
		MeshBuilder.checkMaxVertices ( maxVertices );

		this.#numVertices = numVertices;
		this.#points = new Float32Array ( numVertices * 3 );
		this.#normals = ( hasNormals ? new Float32Array ( numVertices * 3 ) : null );
		this.#colors = ( colorTypes ? new Float32Array ( numVertices * 4 ).fill ( 1 ) : null );
		this.#colorConverters = makeColorConverters ( colorTypes );
		this.#faceColorConverters = makeColorConverters ( faceColorTypes );
		this.#edgeColorConverters = makeColorConverters ( edgeColorTypes );

		// A geometry never needs more vertices than the file has. A closed mesh
		// has about twice as many triangles as vertices, and three times as
		// many edges, so room for four times as many means the vertices are
		// almost always what fills up first.
		this.#maxVertices = Math.min ( maxVertices, Math.max ( numVertices, 3 ) );
		this.#maxPrimitives = ( this.#maxVertices * 4 );

		// When the faces or edges have their own colors, a vertex is copied
		// for each color it's used with, so a geometry can need more vertices
		// than the file has. A vertex of a closed mesh is used by about six
		// triangles, so this is enough even when each face has its own color.
		// A geometry that needs more is split, which is still drawn right.
		this.#maxVerticesWithCopies = Math.min ( maxVertices, Math.max ( numVertices * 6, 3 ) );

		// The geometries share one state of each kind, unless each gets its
		// own random color so that a developer can see them. With colors
		// they're white, so that the colors are drawn as they are.
		this.#hasNormals = hasNormals;
		const getShared = ( hasColors: boolean ) : ( Readonly<IVector4> | null ) =>
			( color ?? ( hasColors ? [ 1, 1, 1, 1 ] : ( DEVELOPER_BUILD ? null : [ 0.5, 0.5, 0.5, 1 ] ) ) );
		const linesHaveColors = ( ( null !== colorTypes ) || ( null !== edgeColorTypes ) );
		const pointsHaveColors = ( null !== colorTypes );
		const triangleColor = getShared ( ( null !== colorTypes ) || ( null !== faceColorTypes ) );
		const lineColor = getShared ( linesHaveColors );
		const pointColor = getShared ( pointsHaveColors );
		this.#triangleState = ( triangleColor ? this.makeState ( triangleColor ) : null );
		this.#lineState = ( lineColor ? this.makeUnlitState ( lineColor ) : null );
		this.#pointState = ( ( linesHaveColors === pointsHaveColors ) ? this.#lineState :
			( pointColor ? this.makeUnlitState ( pointColor ) : null ) );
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
	 * this. Up to PLY_MAX_VERTICES_FOR_16_BIT_INDICES means every geometry
	 * has 16-bit indices, which take half the memory. More than that makes
	 * fewer geometries, which means fewer draw calls, and the ones that use
	 * more than PLY_MAX_VERTICES_FOR_16_BIT_INDICES vertices have 32-bit
	 * indices.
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
	 * Get the array of all the colors.
	 * @returns {Float32Array | null} The linear colors as [ r0, g0, b0, a0,
	 * r1, ... ], or null if there are none.
	 */
	public get colors() : ( Float32Array | null )
	{
		return this.#colors;
	}

	/**
	 * Set the color of a vertex, from the values in the file. Does nothing
	 * when there are no colors.
	 * @param {number} index The index of the vertex.
	 * @param {number} red The red value in the file.
	 * @param {number} green The green value in the file.
	 * @param {number} blue The blue value in the file.
	 */
	public setColor ( index: number, red: number, green: number, blue: number ) : void
	{
		const colors = this.#colors;
		const converters = this.#colorConverters;
		if ( colors && converters )
		{
			const i = index * 4;
			colors[i    ] = converters[0] ( red );
			colors[i + 1] = converters[1] ( green );
			colors[i + 2] = converters[2] ( blue );
		}
	}

	/**
	 * Convert the color of a face or edge from the values in the file.
	 * @param {IColorConverters | null} converters The converters, or null if
	 * these faces or edges have no colors.
	 * @param {ArrayLike<number> | null} values The red, green, and blue in the
	 * file, or null if not given.
	 * @returns {Float32Array | null} The linear color, which is reused for the
	 * next one, or null to use the vertices' colors. It's white when the
	 * faces or edges have colors but this one was not given.
	 */
	protected convertPartColor ( converters: ( IColorConverters | null ), values: ( ArrayLike<number> | null ) ) : ( Float32Array | null )
	{
		if ( !converters )
		{
			return null;
		}
		const color = this.#partColor;
		if ( values )
		{
			color[0] = converters[0] ( values[0] );
			color[1] = converters[1] ( values[1] );
			color[2] = converters[2] ( values[2] );
		}
		else
		{
			color.fill ( 1 );
		}
		return color;
	}

	/**
	 * Add a face. Faces with more than three vertices are split into
	 * triangles that share the first vertex. Faces with fewer are ignored.
	 * @param {ArrayLike<number>} indices The indices of the face's vertices.
	 * @param {number} [count] How many of the indices to use.
	 * @param {ArrayLike<number> | null} [color] The face's red, green, and
	 * blue in the file. It's used when the builder was given the types of the
	 * faces' colors, and is white then if not given.
	 */
	public addFace ( indices: ArrayLike<number>, count = indices.length, color: ( ArrayLike<number> | null ) = null ) : void
	{
		this.#gotFacesOrEdges = true;
		if ( count < 3 )
		{
			return;
		}
		const triangles = this.getTriangles();
		const linear = this.convertPartColor ( this.#faceColorConverters, color );
		for ( let i = 2; i < count; ++i )
		{
			triangles.addTriangle ( indices[0], indices[i - 1], indices[i], linear );
		}
	}

	/**
	 * Add a triangle.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 * @param {number} c The index of the third vertex.
	 * @param {ArrayLike<number> | null} [color] The red, green, and blue in
	 * the file, like a face's.
	 */
	public addTriangle ( a: number, b: number, c: number, color: ( ArrayLike<number> | null ) = null ) : void
	{
		this.#gotFacesOrEdges = true;
		const triangles = this.getTriangles();
		triangles.addTriangle ( a, b, c, this.convertPartColor ( this.#faceColorConverters, color ) );
	}

	/**
	 * Get the triangles, making them when the first one comes.
	 * @returns {Parts} The triangles.
	 */
	protected getTriangles () : Parts
	{
		const ownColors = ( null !== this.#faceColorConverters );
		this.#triangles ??= new Parts ( {
			topology: "triangle-list",
			points: this.#points,
			normals: this.#normals,
			colors: ( ownColors ? null : this.#colors ),
			ownColors,
			maxVertices: ( ownColors ? this.#maxVerticesWithCopies : this.#maxVertices ),
			maxPrimitives: this.#maxPrimitives,
			onGeometry: ( geom ) => { this.addGeometry ( geom, this.#triangleState ?? this.makeState ( makeRandomColor() ) ); },
		} );
		return this.#triangles;
	}

	/**
	 * Add an edge, a line between two vertices.
	 * @param {number} a The index of the first vertex.
	 * @param {number} b The index of the second vertex.
	 * @param {ArrayLike<number> | null} [color] The edge's red, green, and
	 * blue in the file. It's used when the builder was given the types of the
	 * edges' colors, and is white then if not given.
	 */
	public addEdge ( a: number, b: number, color: ( ArrayLike<number> | null ) = null ) : void
	{
		this.#gotFacesOrEdges = true;
		const ownColors = ( null !== this.#edgeColorConverters );
		this.#lines ??= new Parts ( {
			topology: "line-list",
			points: this.#points,
			normals: null, // Lines are drawn without lighting.
			colors: ( ownColors ? null : this.#colors ),
			ownColors,
			maxVertices: ( ownColors ? this.#maxVerticesWithCopies : this.#maxVertices ),
			maxPrimitives: this.#maxPrimitives,
			onGeometry: ( geom ) => { this.addGeometry ( geom, this.#lineState ?? this.makeUnlitState ( makeRandomColor() ) ); },
		} );
		this.#lines.addLine ( a, b, this.convertPartColor ( this.#edgeColorConverters, color ) );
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
	 * vertices. When they fit in one, it uses the arrays of all the points
	 * and colors, without a copy.
	 */
	protected addPoints() : void
	{
		const numVertices = this.#numVertices;
		const maxVertices = this.#maxVertices;
		for ( let first = 0; first < numVertices; first += maxVertices )
		{
			const count = Math.min ( maxVertices, ( numVertices - first ) );
			const all = ( count === numVertices );
			const points = ( all ? this.#points : this.#points.slice ( first * 3, ( first + count ) * 3 ) );
			const colors = ( all ? this.#colors : ( this.#colors?.slice ( first * 4, ( first + count ) * 4 ) ?? null ) );
			const primitives = new Arrays ( { topology: "point-list", first: 0, count } );
			this.addGeometry ( new Geometry ( { points, colors, primitives } ), this.#pointState ?? this.makeUnlitState ( makeRandomColor() ) );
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

