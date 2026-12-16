///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test the line class.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { Line } from "../../../lib/src/Math/Line";


///////////////////////////////////////////////////////////////////////////////
//
//	Test the line class.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Line", function ()
	{
		describe ( "Distance to a point", function ()
		{
			it ( "Should be the shortest distance, whatever the line's length or direction", function ()
			{
				// These are all along the x-axis, at y = 1 and z = 2.
				const lines = [
					new Line ( [ 0, 1, 2 ], [    1, 1, 2 ] ),
					new Line ( [ 5, 1, 2 ], [ -100, 1, 2 ] ),
					new Line ( [ 0, 1, 2 ], [ 1e-3, 1, 2 ] ),
				];
				for ( const line of lines )
				{
					expect ( line.distance ( [ 0.5, 4, 6 ] ) ).to.be.closeTo ( 5, 1e-9 );
				}

				// From the origin to the line through (1,0,0) and (0,1,0).
				const diagonal = new Line ( [ 1, 0, 0 ], [ 0, 1, 0 ] );
				expect ( diagonal.distance ( [ 0, 0, 0 ] ) ).to.be.closeTo ( Math.SQRT1_2, 1e-9 );
			} );

			it ( "Should not stop at the start and end points", function ()
			{
				const line = new Line ( [ 0, 0, 0 ], [ 1, 0, 0 ] );
				expect ( line.distance ( [ 10, 3, 0 ] ) ).to.be.closeTo ( 3, 1e-9 );
				expect ( line.distance ( [ -10, 0, -3 ] ) ).to.be.closeTo ( 3, 1e-9 );
			} );

			it ( "Should be zero for a point on the line", function ()
			{
				const line = new Line ( [ 1, 2, 3 ], [ 4, 6, 8 ] );
				for ( const u of [ -2, 0, 0.25, 1, 5 ] )
				{
					expect ( line.distance ( line.getPoint ( u ) ) ).to.be.closeTo ( 0, 1e-9 );
				}
			} );

			it ( "Should be the distance to the start point when the line has no direction", function ()
			{
				const line = new Line ( [ 1, 1, 1 ], [ 1, 1, 1 ] );
				expect ( line.distance ( [ 1, 4, 5 ] ) ).to.be.closeTo ( 5, 1e-9 );
			} );

			it ( "Should not change the line or the point", function ()
			{
				const line = new Line ( [ 1, 2, 3 ], [ 4, 6, 8 ] );
				const point: [ number, number, number ] = [ 7, 8, 9 ];
				line.distance ( point );
				expect ( line.start ).to.deep.equal ( [ 1, 2, 3 ] );
				expect ( line.end ).to.deep.equal ( [ 4, 6, 8 ] );
				expect ( point ).to.deep.equal ( [ 7, 8, 9 ] );
			} );
		} );
	} );
}
