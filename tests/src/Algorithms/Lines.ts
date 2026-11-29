///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test turning line strips and loops into lists of lines.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { makeVertexSequence } from "../../../lib/src/Algorithms/Triangles";
import {
	loopToLines,
	makeTriangleEdges,
	stripToLines,
	toLines,
} from "../../../lib/src/Algorithms/Lines";


///////////////////////////////////////////////////////////////////////////////
//
//	Helper functions.
//
///////////////////////////////////////////////////////////////////////////////

/**
 * Get the edges, each with its smaller index first, sorted.
 * @param {ArrayLike<number>} lines Two indices for each edge.
 * @returns {string[]} The edges, like "1-2".
 */
const getEdges = ( lines: ArrayLike<number> ) : string[] =>
{
	const edges: string[] = [];
	for ( let i = 0; i < lines.length; i += 2 )
	{
		const [ a, b ] = [ lines[i], lines[i + 1] ];
		edges.push ( `${Math.min ( a, b )}-${Math.max ( a, b )}` );
	}
	return edges.sort();
};

// Five points in a row of squares: bottom left, top left, bottom middle,
// top middle, and bottom right.
const POINTS = new Float32Array ( [ 0, 0, 0,   0, 1, 0,   1, 0, 0,   1, 1, 0,   2, 0, 0 ] );


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Lines", function ()
	{
		it ( "Should turn a strip into lines in glTF's order", function ()
		{
			expect ( Array.from ( stripToLines ( [ 4, 7, 5, 6 ] ) ) ).to.deep.equal ( [
				4, 7,
				7, 5,
				5, 6,
			] );
		} );

		it ( "Should turn a loop into lines, with one more back to the first vertex", function ()
		{
			expect ( Array.from ( loopToLines ( [ 4, 7, 5, 6 ] ) ) ).to.deep.equal ( [
				4, 7,
				7, 5,
				5, 6,
				6, 4,
			] );
		} );

		it ( "Should make no lines from fewer than two vertices", function ()
		{
			for ( const vertices of [ [], [ 3 ] ] )
			{
				expect ( stripToLines ( vertices ).length ).to.equal ( 0 );
				expect ( loopToLines ( vertices ).length ).to.equal ( 0 );
				expect ( toLines ( "line-list", vertices ).length ).to.equal ( 0 );
			}
		} );

		it ( "Should leave out lines with the same vertex at both ends", function ()
		{
			expect ( Array.from ( stripToLines ( [ 0, 1, 1, 2 ] ) ) ).to.deep.equal ( [ 0, 1,   1, 2 ] );
			expect ( Array.from ( loopToLines ( [ 0, 1, 2, 0 ] ) ) ).to.deep.equal ( [ 0, 1,   1, 2,   2, 0 ] );
			expect ( Array.from ( toLines ( "line-list", [ 0, 1,   2, 2,   3, 4 ] ) ) ).to.deep.equal ( [ 0, 1,   3, 4 ] );
		} );

		it ( "Should keep a list, without the vertex left over", function ()
		{
			expect ( Array.from ( toLines ( "line-list", [ 0, 1,   2, 3,   4 ] ) ) ).to.deep.equal ( [ 0, 1,   2, 3 ] );
		} );

		it ( "Should pick each topology's conversion", function ()
		{
			const vertices = makeVertexSequence ( 0, 3 );
			expect ( Array.from ( toLines ( "line-strip", vertices ) ) ).to.deep.equal ( [ 0, 1,   1, 2 ] );
			expect ( Array.from ( toLines ( "line-loop", vertices ) ) ).to.deep.equal ( [ 0, 1,   1, 2,   2, 0 ] );
			expect ( () => toLines ( "line-fan" as "line-list", vertices ) ).to.throw ( "Unknown line topology 'line-fan'" );
		} );

		it ( "Should use 16 bit indices when they fit, and 32 bit when they don't", function ()
		{
			expect ( stripToLines ( [ 0, 65535 ] ) ).to.be.instanceOf ( Uint16Array );
			expect ( stripToLines ( [ 0, 65536 ] ) ).to.be.instanceOf ( Uint32Array );
		} );

		it ( "Should make triangle edges with 16 bit indices when they fit, and 32 bit when they don't", function ()
		{
			// Even when the triangles have 32-bit indices.
			const small = makeTriangleEdges ( POINTS, new Uint32Array ( [ 0, 1, 2 ] ) );
			expect ( small ).to.be.instanceOf ( Uint16Array );
			expect ( getEdges ( small ) ).to.deep.equal ( [ "0-1", "0-2", "1-2" ] );
			expect ( makeTriangleEdges ( POINTS, { first: 0, count: 3 } ) ).to.be.instanceOf ( Uint16Array );

			// A triangle that uses the last of more than 65536 points.
			const many = new Float32Array ( 3 * 65538 );
			many.set ( [ 1, 0, 0 ], 3 * 65536 );
			many.set ( [ 0, 1, 0 ], 3 * 65537 );
			const big = makeTriangleEdges ( many, new Uint32Array ( [ 0, 65536, 65537 ] ) );
			expect ( big ).to.be.instanceOf ( Uint32Array );
			expect ( Math.max ( ...big ) ).to.equal ( 65537 );
		} );

		it ( "Should make the edges of a triangle strip, each once", function ()
		{
			const edges = makeTriangleEdges ( POINTS, new Uint16Array ( [ 0, 1, 2, 3, 4 ] ), "triangle-strip" );
			expect ( getEdges ( edges ) ).to.deep.equal ( [ "0-1", "0-2", "1-2", "1-3", "2-3", "2-4", "3-4" ] );
		} );

		it ( "Should make the same edges for a strip as for its triangles in a list", function ()
		{
			const strip = makeTriangleEdges ( POINTS, new Uint32Array ( [ 0, 1, 2, 3, 4 ] ), "triangle-strip" );
			const list = makeTriangleEdges ( POINTS, new Uint32Array ( [ 0, 1, 2,   1, 3, 2,   2, 3, 4 ] ) );
			expect ( getEdges ( strip ) ).to.deep.equal ( getEdges ( list ) );
		} );

		it ( "Should skip a strip's triangles that have no area", function ()
		{
			const edges = makeTriangleEdges ( POINTS, new Uint16Array ( [ 0, 1, 2, 2, 3, 4 ] ), "triangle-strip" );
			expect ( getEdges ( edges ) ).to.deep.equal ( [ "0-1", "0-2", "1-2", "2-3", "2-4", "3-4" ] );
		} );

		it ( "Should need three indices for each triangle in a list, but not in a strip", function ()
		{
			const indices = new Uint16Array ( [ 0, 1, 2, 3 ] );
			expect ( () => makeTriangleEdges ( POINTS, indices ) ).to.throw ( "not evenly divisible by 3" );
			expect ( getEdges ( makeTriangleEdges ( POINTS, indices, "triangle-strip" ) ) ).to.deep.equal (
				[ "0-1", "0-2", "1-2", "1-3", "2-3" ] );
		} );

		it ( "Should use the vertices in order when there are no indices", function ()
		{
			// A list starting at the second vertex, and a strip of all five.
			const list = makeTriangleEdges ( POINTS, { first: 1, count: 3 } );
			expect ( getEdges ( list ) ).to.deep.equal ( getEdges ( makeTriangleEdges ( POINTS, new Uint16Array ( [ 1, 2, 3 ] ) ) ) );
			const strip = makeTriangleEdges ( POINTS, { first: 0, count: 5 }, "triangle-strip" );
			expect ( getEdges ( strip ) ).to.deep.equal ( [ "0-1", "0-2", "1-2", "1-3", "2-3", "2-4", "3-4" ] );
		} );

		it ( "Should need vertices, and three for each triangle in a list without indices", function ()
		{
			expect ( () => makeTriangleEdges ( POINTS, { first: 0, count: 0 } ) ).to.throw ( "No indices" );
			expect ( () => makeTriangleEdges ( POINTS, { first: 0, count: 4 } ) ).to.throw ( "not evenly divisible by 3" );
		} );

		it ( "Should need points, three numbers for each", function ()
		{
			const indices = new Uint16Array ( [ 0, 1, 2 ] );
			expect ( () => makeTriangleEdges ( new Float32Array ( 0 ), indices ) ).to.throw ( "Invalid points array" );
			expect ( () => makeTriangleEdges ( new Float32Array ( 10 ), indices ) ).to.throw ( "Number of points 10 not evenly divisible by 3" );
		} );

		it ( "Should need at least three vertices for a strip", function ()
		{
			for ( const vertices of [ new Uint16Array ( [ 0 ] ), new Uint16Array ( [ 0, 1 ] ), { first: 0, count: 2 } ] )
			{
				expect ( () => makeTriangleEdges ( POINTS, vertices, "triangle-strip" ) ).to.throw ( "too few for a triangle strip" );
			}
		} );

		it ( "Should not accept a vertex past the last point", function ()
		{
			// There are five points, so 4 is the last.
			expect ( () => makeTriangleEdges ( POINTS, new Uint16Array ( [ 0, 1, 5 ] ) ) ).to.throw ( RangeError, "Vertex 5" );
			expect ( () => makeTriangleEdges ( POINTS, new Uint32Array ( [ 0, 1, 2, 9 ] ), "triangle-strip" ) ).to.throw ( RangeError, "Vertex 9" );
			expect ( () => makeTriangleEdges ( POINTS, { first: 3, count: 3 } ) ).to.throw ( RangeError, "Vertex 5" );
			expect ( () => makeTriangleEdges ( POINTS, { first: 0, count: 6 }, "triangle-strip" ) ).to.throw ( RangeError, "Vertex 5" );

			// Up to the last point is fine.
			expect ( makeTriangleEdges ( POINTS, new Uint16Array ( [ 2, 3, 4 ] ) ).length ).to.equal ( 6 );
			expect ( makeTriangleEdges ( POINTS, { first: 2, count: 3 } ).length ).to.equal ( 6 );
		} );

		it ( "Should need the first vertex and how many to be whole numbers, zero or more", function ()
		{
			for ( const bad of [ -1, 1.5, NaN, Infinity ] )
			{
				expect ( () => makeTriangleEdges ( POINTS, { first: bad, count: 3 } ), `first ${bad}` ).to.throw ( RangeError, "Invalid first vertex" );
				expect ( () => makeTriangleEdges ( POINTS, { first: 0, count: bad } ), `count ${bad}` ).to.throw ( RangeError, "Invalid number of vertices" );
			}
		} );
	} );
}
