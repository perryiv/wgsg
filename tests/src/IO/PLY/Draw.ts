///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test code that draws what the PLY reader makes, to see that see-through
//	faces are drawn see-through, and solid ones solid.
//
//	The model is a unit cube with a color for each side. Three sides are
//	solid and three are half see-through:
//
//	  z = 0: red, solid       x = 1: yellow, alpha 128
//	  z = 1: green, solid     y = 1: cyan, alpha 128
//	  y = 0: blue, solid      x = 0: magenta, alpha 128
//
//	It's drawn with an orthographic camera looking down the -z axis, like
//	the viewer's, on a white background, turned so that a chosen side faces
//	the camera. Each side facing the camera is fully lit, so the pixel in the
//	middle can be worked out: each see-through side lets half of what's
//	behind it show through.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { mat4 } from "gl-matrix";
import { Device } from "../../../../lib/src/Tools/Device";
import { getReader } from "../../../../lib/src/IO/Reader";
import { makeRenderGraphInfo, Root } from "../../../../lib/src/Render";
import { Cull as CullVisitor, Draw as DrawVisitor } from "../../../../lib/src/Visitors";
import { Group, ProjectionNode, Transform } from "../../../../lib/src/Scene";
import { expectPixel, pixelAt } from "../../Helpers/Squares";
import { makeTexture, readPixels, toPixel } from "../../Helpers/Pixels";
import type { IMatrix44 } from "../../../../lib/src/Types";
import "../../../../lib/src/IO/Readers/PLY";


///////////////////////////////////////////////////////////////////////////////
//
//	Helper functions.
//
///////////////////////////////////////////////////////////////////////////////

// The corners of the cube, and its sides, each going around its outside
// counter-clockwise, in the order of the table above.
const CUBE = [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 1, 1, 0 ], [ 0, 1, 0 ], [ 0, 0, 1 ], [ 1, 0, 1 ], [ 1, 1, 1 ], [ 0, 1, 1 ] ];
const SIDES = [ [ 0, 3, 2, 1 ], [ 4, 5, 6, 7 ], [ 0, 1, 5, 4 ], [ 1, 2, 6, 5 ], [ 2, 3, 7, 6 ], [ 3, 0, 4, 7 ] ];
const COLORS = [ [ 255, 0, 0 ], [ 0, 255, 0 ], [ 0, 0, 255 ], [ 255, 255, 0 ], [ 0, 255, 255 ], [ 255, 0, 255 ] ];

// The colors, linear, and the alpha of the see-through sides.
const RED = [ 1, 0, 0 ];
const BLUE = [ 0, 0, 1 ];
const YELLOW = [ 1, 1, 0 ];
const CYAN = [ 0, 1, 1 ];
const MAGENTA = [ 1, 0, 1 ];
const WHITE = [ 1, 1, 1 ];
const ALPHA = 128;

/**
 * Make the PLY file of the cube, like scratch/ply-samples/make_samples.py's
 * face-alpha-ascii.ply.
 * @param {boolean} seeThrough Whether the last three sides are see-through.
 * @returns {File} The file.
 */
const makeCubeFile = ( seeThrough: boolean ) : File =>
{
	const lines = [
		"ply",
		"format ascii 1.0",
		`element vertex ${CUBE.length}`,
		"property float x", "property float y", "property float z",
		`element face ${SIDES.length}`,
		"property list uchar int vertex_indices",
		"property uchar red", "property uchar green", "property uchar blue", "property uchar alpha",
		"end_header",
		...CUBE.map ( ( corner ) => corner.join ( " " ) ),
		...SIDES.map ( ( side, i ) => [ 4, ...side, ...COLORS[i], ( ( seeThrough && ( i >= 3 ) ) ? ALPHA : 255 ) ].join ( " " ) ),
	];
	return new File ( [ lines.join ( "\n" ) + "\n" ], "cube.ply" );
};

/**
 * Read the cube, and draw it with the side facing the camera that the
 * rotation turns toward +z. Return the pixel in the middle.
 * @param {boolean} seeThrough Whether the last three sides are see-through.
 * @param {Function} rotate Turns the cube, about its center.
 * @returns {Promise<number[]>} The pixel, in RGBA order.
 */
const drawCube = async ( seeThrough: boolean, rotate: ( m: mat4 ) => void ) : Promise < number[] > =>
{
	const model = await getReader ( "ply" )!().read ( makeCubeFile ( seeThrough ) );

	// Put the cube's center three units in front of the camera.
	const matrix = mat4.create();
	mat4.translate ( matrix, matrix, [ 0, 0, -3 ] );
	rotate ( matrix );
	mat4.translate ( matrix, matrix, [ -0.5, -0.5, -0.5 ] );
	const transform = new Transform ( Array.from ( matrix ) as IMatrix44 );
	transform.addChild ( model );

	// The camera sees x and y from -1 to 1, looking down -z.
	const projection = new ProjectionNode ( Array.from ( mat4.orthoZO ( mat4.create(), -1, 1, -1, 1, 0.1, 10 ) ) as IMatrix44 );
	projection.addChild ( transform );
	const scene = new Group();
	scene.addChild ( projection );

	// Draw it on white.
	const root = new Root();
	const cv = new CullVisitor ( { root } );
	cv.renderGraphInfo = makeRenderGraphInfo();
	cv.reset();
	scene.accept ( cv );
	const texture = makeTexture ( 32 );
	const dv = new DrawVisitor ( { texture } );
	dv.clearColor = [ 1, 1, 1, 1 ];
	dv.draw ( root, 1 );
	const pixels = await readPixels ( texture );
	texture.destroy();
	return pixelAt ( pixels, 0, 0 );
};

/**
 * Get the pixel for linear colors, each drawn over the one after it.
 * @param {number[][]} layers The colors, nearest first, then the one behind
 * everything, which is solid.
 * @param {number} alpha The alpha of each one but the last, from 0 to 1.
 * @returns {number[]} The pixel, in RGBA order.
 */
const blend = ( layers: number[][], alpha: number ) : number[] =>
{
	let color = layers[layers.length - 1];
	for ( let i = layers.length - 2; i >= 0; --i )
	{
		const front = layers[i];
		color = color.map ( ( behind, c ) => ( ( alpha * front[c] ) + ( ( 1 - alpha ) * behind ) ) );
	}
	return [ ...color.map ( toPixel ), 255 ];
};


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Draw", function ()
	{
		const alpha = ( ALPHA / 255 );

		beforeEach ( function ()
		{
			if ( !Device.valid )
			{
				this.skip();
			}
		} );

		it ( "Should draw the see-through sides see-through, farthest first", async function ()
		{
			// Yellow in front, then magenta, then the white background.
			const toward = ( m: mat4 ) => { mat4.rotateY ( m, m, -Math.PI / 2 ); }; // x = 1 faces the camera.
			expectPixel ( await drawCube ( true, toward ), blend ( [ YELLOW, MAGENTA, WHITE ], alpha ) );

			// The same cube with all its sides solid shows only yellow.
			expectPixel ( await drawCube ( false, toward ), [ 255, 255, 0, 255 ] );
		} );

		it ( "Should draw a solid side as it is, in front of see-through ones", async function ()
		{
			// Red faces the camera.
			const pixel = await drawCube ( true, ( m ) => { mat4.rotateY ( m, m, Math.PI ); } );
			expectPixel ( pixel, blend ( [ RED ], alpha ) );
		} );

		it ( "Should draw a solid side behind a see-through one", async function ()
		{
			// Cyan in front of the inside of the solid blue side.
			const pixel = await drawCube ( true, ( m ) => { mat4.rotateX ( m, m, Math.PI / 2 ); } );
			expectPixel ( pixel, blend ( [ CYAN, BLUE ], alpha ) );
			expect ( pixel[2] ).to.equal ( 255 ); // Nothing of the white background.
		} );
	} );
}
