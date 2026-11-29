///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test the index format that strips with indices need in their pipeline.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { Arrays, Geometry, Indexed } from "../../../../lib/src/Scene";


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Strip index format", function ()
	{
		it ( "Should be the index type of strips with indices", function ()
		{
			const small = new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 0, 1, 2, 3 ] ) } );
			const large = new Indexed ( { topology: "line-strip", indices: new Uint32Array ( [ 0, 1, 2 ] ) } );
			expect ( small.stripIndexFormat ).to.equal ( "uint16" );
			expect ( large.stripIndexFormat ).to.equal ( "uint32" );
		} );

		it ( "Should be undefined for lists, strips without indices, and no indices", function ()
		{
			const list = new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 0, 1, 2 ] ) } );
			const arrays = new Arrays ( { topology: "triangle-strip", count: 4 } );
			const empty = new Indexed ( { topology: "line-strip", indices: new Uint16Array ( [ 0, 1 ] ) } );
			empty.indices = null;
			expect ( list.stripIndexFormat ).to.be.undefined;
			expect ( arrays.stripIndexFormat ).to.be.undefined;
			expect ( empty.stripIndexFormat ).to.be.undefined;
		} );

		it ( "Should give a geometry a separate topology for each strip index format", function ()
		{
			const geom = new Geometry ( {
				points: new Float32Array ( [ 0, 0, 0,   1, 0, 0,   0, 1, 0,   1, 1, 0 ] ),
				primitives: [
					new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 0, 1, 2, 3 ] ) } ),
					new Arrays ( { topology: "triangle-strip", count: 4 } ),
					new Indexed ( { topology: "triangle-strip", indices: new Uint32Array ( [ 0, 1, 2, 3 ] ) } ),
					new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 3, 2, 1, 0 ] ) } ),
				],
			} );
			const found: [ GPUPrimitiveTopology, ( GPUIndexFormat | undefined ) ][] = [];
			geom.forEachTopology ( ( topology, format ) => { found.push ( [ topology, format ] ); } );
			expect ( found ).to.deep.equal ( [
				[ "triangle-strip", "uint16" ],
				[ "triangle-strip", undefined ],
				[ "triangle-strip", "uint32" ],
			] );
		} );
	} );
}
