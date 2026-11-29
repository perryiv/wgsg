///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Algorithms for lines.
//
//	Line strips and loops can be turned into lists of lines, two indices for
//	each line, so that everything else (drawing and intersections) only has
//	to handle lists. WebGPU has no loops, and strips would need more
//	pipeline settings, so lists are also simpler to draw. The lines are in
//	glTF's order:
//	- Strip: line i is ( v[i], v[i + 1] ).
//	- Loop: the same, and then a last line from the last vertex back to the
//	  first.
//	https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#topology-types
//	Lines with the same vertex at both ends have no length, and are left out.
//
///////////////////////////////////////////////////////////////////////////////

import { type IIndices, shrinkIndices } from "./Indices";
import type { IVector3 } from "../Types";


///////////////////////////////////////////////////////////////////////////////
//
//	Make a key for the given points.
//
///////////////////////////////////////////////////////////////////////////////

const makeKey = ( p0: IVector3, p1: IVector3 ) : string =>
{
	const answer = [
		p0.toString(),
		p1.toString(),
	];

	answer.sort();

	return answer.join ( "," );
}


///////////////////////////////////////////////////////////////////////////////
//
//	Given a sequence of points as [ x0, x1, x2, ... ] and the vertices of a
//	triangle list or strip, make the line-list indices that are the triangle
//	edges. The vertices are indices, or for vertices without indices, the
//	first one and how many, which are used in order. In a strip, triangle i
//	uses vertices i, i + 1, and i + 2, and the triangles that repeat an index
//	have no area, so they're skipped. Which way each triangle goes around
//	doesn't matter for its edges. The line indices are 16 bits each if they
//	fit.
//
///////////////////////////////////////////////////////////////////////////////

export type ITriangleEdgeVertices = ( Uint32Array | Uint16Array | { first: number, count: number } );

export const makeTriangleEdges = ( points: Float32Array, vertices: ITriangleEdgeVertices,
	topology: ( "triangle-list" | "triangle-strip" ) = "triangle-list" ) : IIndices =>
{
	// Check input.
	if ( points.length <= 0 )
	{
		throw new Error ( "Invalid points array when making triangle edges" );
	}

	// Check input.
	if ( 0 !== ( points.length % 3 ) ) // x, y, z, x, y, z, ...
	{
		throw new Error ( `Number of points ${points.length} not evenly divisible by 3 when making triangle edges` );
	}

	// The indices, if there are any. Otherwise the vertices are used in
	// order, starting with the first.
	const indices = ( ( "first" in vertices ) ? null : vertices );
	const first = ( ( "first" in vertices ) ? vertices.first : 0 );
	const numIndices = ( ( "first" in vertices ) ? vertices.count : vertices.length );

	// Check input. Without indices, the first vertex and how many have to be
	// whole numbers, zero or more.
	if ( ( !Number.isInteger ( first ) ) || ( first < 0 ) )
	{
		throw new RangeError ( `Invalid first vertex ${first} when making triangle edges` );
	}
	if ( ( !Number.isInteger ( numIndices ) ) || ( numIndices < 0 ) )
	{
		throw new RangeError ( `Invalid number of vertices ${numIndices} when making triangle edges` );
	}

	// Check input.
	if ( numIndices <= 0 )
	{
		throw new Error ( "No indices when making triangle edges" );
	}

	// Check input. A list has three indices for each triangle, and a strip
	// has one more triangle for each index after the first two.
	const strip = ( "triangle-strip" === topology );
	if ( ( !strip ) && ( 0 !== ( numIndices % 3 ) ) )
	{
		throw new Error ( `Number of indices ${numIndices} not evenly divisible by 3 when making triangle edges` );
	}
	if ( strip && ( numIndices < 3 ) )
	{
		throw new Error ( `Number of indices ${numIndices} is too few for a triangle strip when making triangle edges` );
	}
	const step = ( strip ? 1 : 3 );

	// Check input. Every vertex has to be one of the points.
	const numPoints = ( points.length / 3 );
	let largest = ( first + numIndices - 1 );
	if ( indices )
	{
		largest = 0;
		for ( let i = 0; i < numIndices; ++i )
		{
			largest = Math.max ( largest, indices[i] );
		}
	}
	if ( largest >= numPoints )
	{
		throw new RangeError ( `Vertex ${largest} is past the last of the ${numPoints} points when making triangle edges` );
	}

	// No repeated edges.
	const repeats = new Set < string > ();

	// These will be the indices for the lines.
	// TODO: Is there a way to predict the number and allocate a Uint32Array?
	const lines = new Array < number > ();

	// For speed.
	let i0 = 0; let i1 = 0; let i2 = 0;
	let o0 = 0; let o1 = 0; let o2 = 0;
	let x0 = 0; let y0 = 0; let z0 = 0;
	let x1 = 0; let y1 = 0; let z1 = 0;
	let x2 = 0; let y2 = 0; let z2 = 0;

	// For speed, the keys in the set.
	let l01 = "";	let l12 = "";	let l20 = "";

	// For speed, temporary points.
	const p0: IVector3 = [ 0, 0, 0 ];
	const p1: IVector3 = [ 0, 0, 0 ];
	const p2: IVector3 = [ 0, 0, 0 ];

	// For each triangle ...
	for ( let i = 0; ( i + 2 ) < numIndices; i += step )
	{
		i0 = ( indices ? indices[ i + 0 ] : ( first + i + 0 ) ); // Index of point 0.
		i1 = ( indices ? indices[ i + 1 ] : ( first + i + 1 ) ); // Index of point 1.
		i2 = ( indices ? indices[ i + 2 ] : ( first + i + 2 ) ); // Index of point 2.

		// Skip a strip's triangles that have no area.
		if ( strip && ( ( i0 === i1 ) || ( i1 === i2 ) || ( i0 === i2 ) ) )
		{
			continue;
		}

		o0 = i0 * 3; // Array offset for point 0.
		o1 = i1 * 3; // Array offset for point 1.
		o2 = i2 * 3; // Array offset for point 2.

		x0 = points[ o0 + 0 ];
		y0 = points[ o0 + 1 ];
		z0 = points[ o0 + 2 ];

		x1 = points[ o1 + 0 ];
		y1 = points[ o1 + 1 ];
		z1 = points[ o1 + 2 ];

		x2 = points[ o2 + 0 ];
		y2 = points[ o2 + 1 ];
		z2 = points[ o2 + 2 ];

		p0[0] = x0; p0[1] = y0; p0[2] = z0;
		p1[0] = x1; p1[1] = y1; p1[2] = z1;
		p2[0] = x2; p2[1] = y2; p2[2] = z2;

		// Make the keys so we can check repeats.
		l01 = makeKey ( p0, p1 );
		l12 = makeKey ( p1, p2 );
		l20 = makeKey ( p2, p0 );

		// Add the lines that we have not seen before.
		if ( false === repeats.has ( l01 ) )
		{
			repeats.add ( l01 );
			lines.push ( i0, i1 );
		}
		if ( false === repeats.has ( l12 ) )
		{
			repeats.add ( l12 );
			lines.push ( i1, i2 );
		}
		if ( false === repeats.has ( l20 ) )
		{
			repeats.add ( l20 );
			lines.push ( i2, i0 );
		}
	}

	// Help with memory use. We're done with this.
	repeats.clear();

	// This is the array of indices we wanted, 16 bits each if they fit. The
	// lines use only the vertices we checked, so none is larger.
	const answer = shrinkIndices ( lines, largest );

	// Help delete memory. We're done with this.
	lines.length = 0;

	// Return the answer.
	return answer;
}


///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export type ILineTopology = ( "line-list" | "line-strip" | "line-loop" );

// The indices of the lines' vertices, 16 or 32 bits each.
export type ILineIndices = ( Uint16Array | Uint32Array );


///////////////////////////////////////////////////////////////////////////////
/**
 * Put the lines in an array, 16 bits each if they fit, leaving out those
 * with the same vertex at both ends.
 * @param {number[]} lines - Two indices for each line.
 * @returns {ILineIndices} The indices.
 */
///////////////////////////////////////////////////////////////////////////////

const toArray = ( lines: readonly number[] ) : ILineIndices =>
{
	const kept: number[] = [];
	let largest = 0;
	for ( let i = 0; ( i + 1 ) < lines.length; i += 2 )
	{
		const a = lines[i];
		const b = lines[i + 1];
		if ( a !== b )
		{
			kept.push ( a, b );
			largest = Math.max ( largest, a, b );
		}
	}
	return shrinkIndices ( kept, largest );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Turn a line strip into a list of lines.
 * @param {ArrayLike<number>} vertices - The strip's vertex indices.
 * @returns {ILineIndices} Two indices for each line.
 */
///////////////////////////////////////////////////////////////////////////////

export const stripToLines = ( vertices: ArrayLike<number> ) : ILineIndices =>
{
	const lines: number[] = [];
	for ( let i = 0; ( i + 1 ) < vertices.length; ++i )
	{
		lines.push ( vertices[i], vertices[i + 1] );
	}
	return toArray ( lines );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Turn a line loop into a list of lines. It's a strip with one more line,
 * from the last vertex back to the first.
 * @param {ArrayLike<number>} vertices - The loop's vertex indices.
 * @returns {ILineIndices} Two indices for each line.
 */
///////////////////////////////////////////////////////////////////////////////

export const loopToLines = ( vertices: ArrayLike<number> ) : ILineIndices =>
{
	const lines: number[] = [];
	const count = vertices.length;
	for ( let i = 0; ( i + 1 ) < count; ++i )
	{
		lines.push ( vertices[i], vertices[i + 1] );
	}
	if ( count > 1 )
	{
		lines.push ( vertices[count - 1], vertices[0] );
	}
	return toArray ( lines );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Turn lines of any topology into a list of lines. A list stays the same,
 * without the lines that have the same vertex at both ends, and without the
 * vertex left over after the last whole line.
 * @param {ILineTopology} topology - How the vertices make lines.
 * @param {ArrayLike<number>} vertices - The vertex indices. For vertices
 * without indices, use makeVertexSequence().
 * @returns {ILineIndices} Two indices for each line.
 */
///////////////////////////////////////////////////////////////////////////////

export const toLines = ( topology: ILineTopology, vertices: ArrayLike<number> ) : ILineIndices =>
{
	switch ( topology )
	{
		case "line-strip": return stripToLines ( vertices );
		case "line-loop": return loopToLines ( vertices );
		case "line-list": return toArray ( Array.from ( vertices ) );
		default:
		{
			throw new Error ( `Unknown line topology '${topology as string}'` );
		}
	}
};
