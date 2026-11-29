///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test building the triangle edges of triangle strips.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { buildTriangleEdges } from "../../../lib/src/Builders/Lines";
import { Arrays, Geometry, Indexed } from "../../../lib/src/Scene";


///////////////////////////////////////////////////////////////////////////////
//
//	Helper functions and constants.
//
///////////////////////////////////////////////////////////////////////////////

// A junk point, and then the corners of a square: bottom left, bottom
// right, top left, and top right.
const POINTS = new Float32Array ( [ 9, 9, 9,   0, 0, 0,   1, 0, 0,   0, 1, 0,   1, 1, 0 ] );

/**
 * Get the edges of the geometry, each with its smaller index first, sorted.
 * @param {Geometry | null} geom The geometry with the edges.
 * @returns {string[]} The edges, like "1-2".
 */
const getEdges = ( geom: ( Geometry | null ) ) : string[] =>
{
	expect ( geom ).to.be.instanceOf ( Geometry );
	const prims = geom!.primitives![0] as Indexed;
	expect ( prims.topology ).to.equal ( "line-list" );
	const values = Array.from ( prims.indices!.values! );
	const edges: string[] = [];
	for ( let i = 0; i < values.length; i += 2 )
	{
		const [ a, b ] = [ values[i], values[i + 1] ];
		edges.push ( `${Math.min ( a, b )}-${Math.max ( a, b )}` );
	}
	return edges.sort();
};

// The edges of the square's two triangles: the four sides and the diagonal
// from bottom right to top left, each once.
const SQUARE_EDGES = [ "1-2", "1-3", "2-3", "2-4", "3-4" ];


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Triangle edges", function ()
	{
		it ( "Should build the edges of a triangle strip with indices", function ()
		{
			const primitives = new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 1, 2, 3, 4 ] ) } );
			expect ( getEdges ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives } ) ) ) ).to.deep.equal ( SQUARE_EDGES );
		} );

		it ( "Should build the edges of a triangle strip without indices", function ()
		{
			const primitives = new Arrays ( { topology: "triangle-strip", first: 1, count: 4 } );
			expect ( getEdges ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives } ) ) ) ).to.deep.equal ( SQUARE_EDGES );
		} );

		it ( "Should leave out the triangles of a strip that have no area", function ()
		{
			// The repeated 2 makes two triangles with no area, which join the
			// square to one more triangle.
			const points = new Float32Array ( [ ...POINTS, 2, 0, 0 ] );
			const primitives = new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 3, 1, 4, 2, 2, 5, 4 ] ) } );
			const edges = getEdges ( buildTriangleEdges ( new Geometry ( { points, primitives } ) ) );
			expect ( edges ).to.deep.equal ( [ "1-3", "1-4", "1-2", "2-4", "2-5", "3-4", "4-5" ].sort() );
		} );

		it ( "Should build the same edges for a strip as for its triangles in a list", function ()
		{
			const strip = new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 1, 2, 3, 4 ] ) } );
			const list = new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 1, 2, 3,   2, 4, 3 ] ) } );
			expect ( getEdges ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives: strip } ) ) ) ).to.deep.equal (
				getEdges ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives: list } ) ) ) );
		} );

		it ( "Should not build edges for points and lines", function ()
		{
			for ( const topology of [ "point-list", "line-list", "line-strip" ] as const )
			{
				const primitives = new Arrays ( { topology, first: 1, count: 4 } );
				expect ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives } ) ), topology ).to.be.null;
			}
		} );
	} );
}
