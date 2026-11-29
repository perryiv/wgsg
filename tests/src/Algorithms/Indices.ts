///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test code for making arrays of indices as small as they can be.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { DEVELOPER_BUILD } from "../../../lib/src/Tools/Environment";
import {
	getLargestIndex,
	makeIndices,
	MAX_16_BIT_INDEX,
	shrinkIndices,
} from "../../../lib/src/Algorithms/Indices";


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Indices", function ()
	{
		it ( "Should have the largest index that fits in 16 bits", function ()
		{
			expect ( MAX_16_BIT_INDEX ).to.equal ( 65535 );
		} );

		it ( "Should make an array of zeros, 16 bits each when the largest index fits", function ()
		{
			const small = makeIndices ( 5, MAX_16_BIT_INDEX );
			expect ( small ).to.be.instanceOf ( Uint16Array );
			expect ( Array.from ( small ) ).to.deep.equal ( [ 0, 0, 0, 0, 0 ] );
			expect ( makeIndices ( 0, 0 ) ).to.be.instanceOf ( Uint16Array );
			const big = makeIndices ( 3, MAX_16_BIT_INDEX + 1 );
			expect ( big ).to.be.instanceOf ( Uint32Array );
			expect ( big.length ).to.equal ( 3 );
		} );

		it ( "Should reject a bad count or largest index when making an array", function ()
		{
			for ( const bad of [ -1, 1.5, NaN, Infinity ] )
			{
				expect ( () => makeIndices ( bad, 3 ) ).to.throw ( RangeError, `Invalid number of indices ${bad}` );
				expect ( () => makeIndices ( 3, bad ) ).to.throw ( RangeError, `Invalid largest index ${bad}` );
			}
		} );

		it ( "Should find the largest index", function ()
		{
			expect ( getLargestIndex ( [ 3, 9, 2 ] ) ).to.equal ( 9 );
			expect ( getLargestIndex ( new Uint32Array ( [ 70000, 1 ] ) ) ).to.equal ( 70000 );
			expect ( getLargestIndex ( [] ) ).to.equal ( 0 );
			for ( const bad of [ -1, 1.5, NaN ] )
			{
				expect ( () => getLargestIndex ( [ 0, bad ] ) ).to.throw ( RangeError, `Invalid index ${bad} at 1` );
			}
		} );

		it ( "Should return 16-bit indices as they are", function ()
		{
			const indices = new Uint16Array ( [ 0, 1, 2 ] );
			expect ( shrinkIndices ( indices ) ).to.equal ( indices );
			expect ( shrinkIndices ( indices, 2 ) ).to.equal ( indices );
		} );

		it ( "Should copy 32-bit indices into 16 bits when they fit, and leave them alone", function ()
		{
			const indices = new Uint32Array ( [ 0, MAX_16_BIT_INDEX, 7 ] );
			for ( const largest of [ undefined, MAX_16_BIT_INDEX ] )
			{
				const answer = shrinkIndices ( indices, largest );
				expect ( answer ).to.be.instanceOf ( Uint16Array );
				expect ( Array.from ( answer ) ).to.deep.equal ( [ 0, MAX_16_BIT_INDEX, 7 ] );
			}
			expect ( indices ).to.be.instanceOf ( Uint32Array );
			expect ( Array.from ( indices ) ).to.deep.equal ( [ 0, MAX_16_BIT_INDEX, 7 ] );
		} );

		it ( "Should return 32-bit indices as they are when one needs 32 bits", function ()
		{
			const indices = new Uint32Array ( [ 0, MAX_16_BIT_INDEX + 1, 7 ] );
			expect ( shrinkIndices ( indices ) ).to.equal ( indices );
			expect ( shrinkIndices ( indices, MAX_16_BIT_INDEX + 1 ) ).to.equal ( indices );
		} );

		it ( "Should use the largest given without looking, even when it's more than the real largest", function ()
		{
			// The number of vertices less one is more than any index here, so
			// they stay 32 bits.
			const indices = new Uint32Array ( [ 0, 1, 2 ] );
			expect ( shrinkIndices ( indices, MAX_16_BIT_INDEX + 1 ) ).to.equal ( indices );
		} );

		it ( "Should make a typed array from a plain array, 16 bits each when they fit", function ()
		{
			const small = shrinkIndices ( [ 0, 1, MAX_16_BIT_INDEX ] );
			expect ( small ).to.be.instanceOf ( Uint16Array );
			expect ( Array.from ( small ) ).to.deep.equal ( [ 0, 1, MAX_16_BIT_INDEX ] );
			const big = shrinkIndices ( [ 0, 1, MAX_16_BIT_INDEX + 1 ] );
			expect ( big ).to.be.instanceOf ( Uint32Array );
			expect ( Array.from ( big ) ).to.deep.equal ( [ 0, 1, MAX_16_BIT_INDEX + 1 ] );
			expect ( shrinkIndices ( [] ) ).to.be.instanceOf ( Uint16Array );
		} );

		it ( "Should reject a bad index in a plain array, and a bad largest index", function ()
		{
			for ( const bad of [ -1, 1.5, NaN ] )
			{
				expect ( () => shrinkIndices ( [ 0, bad ] ) ).to.throw ( RangeError, `Invalid index ${bad} at 1` );
				expect ( () => shrinkIndices ( new Uint32Array ( [ 0, 1 ] ), bad ) ).to.throw ( RangeError, `Invalid largest index ${bad}` );
			}
		} );

		it ( "Should check the largest given in a developer build", function ()
		{
			const indices = new Uint32Array ( [ 0, 70000 ] );
			if ( DEVELOPER_BUILD )
			{
				expect ( () => shrinkIndices ( indices, 3 ) ).to.throw ( RangeError, "The largest index is 70000, not 3 or less" );
			}
			else
			{
				// It's trusted, so the large index doesn't fit.
				expect ( shrinkIndices ( indices, 3 ) ).to.be.instanceOf ( Uint16Array );
			}
		} );
	} );
}
