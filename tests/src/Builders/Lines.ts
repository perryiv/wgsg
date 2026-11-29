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

		it ( "Should build the edges of a triangle list without indices", function ()
		{
			// The first point is not in the list, so the triangle is 1, 2, 3.
			const primitives = new Arrays ( { topology: "triangle-list", first: 1, count: 3 } );
			expect ( getEdges ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives } ) ) ) ).to.deep.equal ( [ "1-2", "1-3", "2-3" ] );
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

		it ( "Should not build edges without points, three numbers for each", function ()
		{
			const primitives = new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 0, 1, 2 ] ) } );
			expect ( buildTriangleEdges ( new Geometry ( { primitives } ) ) ).to.be.null;
			expect ( buildTriangleEdges ( new Geometry ( { points: new Float32Array ( 0 ), primitives } ) ) ).to.be.null;
			expect ( buildTriangleEdges ( new Geometry ( { points: new Float32Array ( 10 ), primitives } ) ) ).to.be.null;
		} );

		it ( "Should not build edges without exactly one list of primitives", function ()
		{
			expect ( buildTriangleEdges ( new Geometry ( { points: POINTS } ) ) ).to.be.null;
			const a = new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 1, 2, 3 ] ) } );
			const b = new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 2, 4, 3 ] ) } );
			expect ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives: [ a, b ] } ) ) ).to.be.null;
		} );

		it ( "Should not build edges without vertices, or without enough for a triangle", function ()
		{
			const noIndices = new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 1, 2, 3 ] ) } );
			noIndices.indices = null;
			const cases = [
				[ "no indices", noIndices ],
				[ "no vertices", new Arrays ( { topology: "triangle-list", first: 1, count: 0 } ) ],
				[ "uneven list", new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 1, 2, 3, 4 ] ) } ) ],
				[ "uneven list without indices", new Arrays ( { topology: "triangle-list", first: 1, count: 4 } ) ],
				[ "short strip", new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 1, 2 ] ) } ) ],
				[ "short strip without indices", new Arrays ( { topology: "triangle-strip", first: 1, count: 2 } ) ],
			] as const;
			for ( const [ name, primitives ] of cases )
			{
				expect ( buildTriangleEdges ( new Geometry ( { points: POINTS, primitives } ) ), name ).to.be.null;
			}
		} );

		it ( "Should throw when a vertex is past the last point", function ()
		{
			const indexed = new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 1, 2, 3, 5 ] ) } );
			expect ( () => buildTriangleEdges ( new Geometry ( { points: POINTS, primitives: indexed } ) ) ).to.throw ( RangeError );
			const arrays = new Arrays ( { topology: "triangle-list", first: 3, count: 3 } );
			expect ( () => buildTriangleEdges ( new Geometry ( { points: POINTS, primitives: arrays } ) ) ).to.throw ( RangeError );
		} );
	} );
}
