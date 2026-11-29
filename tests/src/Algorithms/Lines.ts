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
	stripToLines,
	toLines,
} from "../../../lib/src/Algorithms/Lines";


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
	} );
}
