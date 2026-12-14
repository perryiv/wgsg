///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test the draw visitor by drawing into a texture and reading the pixels.
//
///////////////////////////////////////////////////////////////////////////////

import { Device } from "../../../lib/src/Tools/Device";
import { expect } from "chai";
import { FlatShading } from "../../../lib/src/Shaders/FlatShading";
import { SolidColor } from "../../../lib/src/Shaders/SolidColor";
import { FlatEdges } from "../../../lib/src/Shaders/FlatEdges";
import { getPixel, type IPixels, makeTexture, readPixels, toLinear, toPixel } from "../Helpers/Pixels";
import { loseDevice } from "../Helpers/DeviceLoss";
import { buildTransparentScene } from "../../../lib/src/Builders/Transparent";
import { makeRenderGraphInfo, Root } from "../../../lib/src/Render";
import { DEFAULT_DIFFUSE, TRANSPARENT_BIN } from "../../../lib/src/Tools/Constants";
import type { IRenderGraphInfo, IVector3, IVector4 } from "../../../lib/src/Types";
import {
	Arrays,
	ColorAttribute,
	Depth,
	Geometry,
	Group,
	type IBinSort,
	Indexed,
	State,
	Transform,
	TwoSidedLight,
} from "../../../lib/src/Scene";
import {
	Cull as CullVisitor,
	Draw as DrawVisitor,
} from "../../../lib/src/Visitors";


///////////////////////////////////////////////////////////////////////////////
//
//	Helpers. The camera and projection are both the identity, so the points
//	are where they end up on the screen: x and y from -1 to 1, with y up.
//
///////////////////////////////////////////////////////////////////////////////

const SIZE = 32;
const BLUE: IVector4 = [ 0, 0, 1, 1 ];
const RED: IVector4 = [ 1, 0, 0, 1 ];
const GREEN: IVector4 = [ 0, 1, 0, 1 ];
const YELLOW: IVector4 = [ 1, 1, 0, 1 ];

// The y of the center of the row of pixels 8 from the top, for lines one
// pixel wide.
const LINE_Y = ( 1 - ( 8.5 * 2 / SIZE ) );

// The ambient light (0.1, linear) times the default ambient color (0.2,
// sRGB, so it's made linear first), and as a pixel value. It's added to
// every lit color, so black is [ A, A, A ].
const AMBIENT = ( 0.1 * toLinear ( 0.2 ) );
const A = toPixel ( AMBIENT );

// The default diffuse gray (0.8, sRGB) lit head on, plus the ambient.
const GRAY = toPixel ( toLinear ( 0.8 ) + AMBIENT );

// Half-transparent red and green squares, lit head on, so with the ambient
// too, blended in linear values over the blue background: red over the
// background, green over red over it, and red over green over it.
const RED_OVER_BLUE = [ toPixel ( 0.5 ), toPixel ( 0.5 * AMBIENT ), toPixel ( 0.5 + ( 0.5 * AMBIENT ) ), 255 ];
const GREEN_OVER_RED = [ toPixel ( 0.25 + ( 0.5 * AMBIENT ) ), toPixel ( 0.5 + ( 0.25 * AMBIENT ) ), toPixel ( 0.25 + ( 0.75 * AMBIENT ) ), 255 ];
const RED_OVER_GREEN = [ toPixel ( 0.5 + ( 0.25 * AMBIENT ) ), toPixel ( 0.25 + ( 0.5 * AMBIENT ) ), toPixel ( 0.25 + ( 0.75 * AMBIENT ) ), 255 ];

/**
 * Make a square in front of the camera.
 * @param {IVector3} center - The center.
 * @param {boolean} facingCamera - True if the front of it faces the camera.
 * @param {State} state - The state.
 * @returns {Geometry} The square.
 */
const makeSquare = ( center: IVector3, facingCamera: boolean, state: State ) : Geometry =>
{
	const h = 0.4;
	const [ x, y, z ] = center;
	const points = [ x - h, y - h, z,   x + h, y - h, z,   x + h, y + h, z,   x - h, y + h, z ];
	const indices = ( facingCamera ? [ 0, 1, 2,   0, 2, 3 ] : [ 0, 2, 1,   0, 3, 2 ] );
	const square = new Geometry ( {
		points: new Float32Array ( points ),
		primitives: new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( indices ) } ),
	} );
	square.state = state;
	return square;
};

/**
 * Cull and draw the scene into a texture, and read the pixels.
 * @param {Group} scene - The scene.
 * @param {IRenderGraphInfo} [info] - Where both visitors count what they did.
 * @param {boolean} [keepPerformanceInfo] - False to not count the draw calls.
 * @returns {Promise<IPixels>} The pixels.
 */
const drawScene = async ( scene: Group, info: IRenderGraphInfo = makeRenderGraphInfo(), keepPerformanceInfo = true ) : Promise < IPixels > =>
{
	const root = new Root();
	const cv = new CullVisitor ( { root } );
	cv.renderGraphInfo = info;
	cv.reset();
	scene.accept ( cv );

	const texture = makeTexture ( SIZE );
	const dv = new DrawVisitor ( { texture } );
	dv.renderGraphInfo = info;
	dv.keepPerformanceInfo = keepPerformanceInfo;
	dv.clearColor = BLUE;
	dv.draw ( root, 1 );
	const pixels = await readPixels ( texture );
	texture.destroy();
	return pixels;
};

/**
 * Get the pixel at a point on the screen.
 * @param {IPixels} pixels - The pixels.
 * @param {number} x - From -1 (left) to 1 (right).
 * @param {number} y - From -1 (bottom) to 1 (top).
 * @returns {number[]} The pixel, in RGBA order.
 */
const pixelAt = ( pixels: IPixels, x: number, y: number ) : number[] =>
{
	const column = Math.floor ( ( ( x + 1 ) / 2 ) * SIZE );
	const row = Math.floor ( ( ( 1 - y ) / 2 ) * SIZE );
	return getPixel ( pixels, column, row );
};

/**
 * Expect the pixel to be close to the expected one, give or take rounding.
 * @param {number[]} pixel - The pixel.
 * @param {number[]} expected - The expected pixel, in RGBA order.
 */
const expectPixel = ( pixel: number[], expected: number[] ) : void =>
{
	expect ( pixel.length ).to.equal ( expected.length );
	for ( let i = 0; i < expected.length; ++i )
	{
		expect ( pixel[i], `channel ${i} of [${pixel.join ( ", " )}]` ).to.be.closeTo ( expected[i], 2 );
	}
};

/**
 * Make a semi-transparent state in the transparent bin.
 * @param {IVector4} color - The color. Its alpha should be below one.
 * @param {boolean} depthWrite - Whether to write depth.
 * @returns {State} The state.
 */
const makeTransparentState = ( color: IVector4, depthWrite: boolean ) : State =>
{
	const state = FlatShading.makeState();
	state.addAttribute ( new ColorAttribute ( color ) );
	state.addAttribute ( new Depth ( { write: depthWrite } ) );
	state.bin = TRANSPARENT_BIN;
	return state;
};

/**
 * Expect the pixel to be the default diffuse gray plus the ambient, give or
 * take rounding.
 * @param {number[]} pixel - The pixel.
 */
const expectGray = ( pixel: number[] ) : void =>
{
	expectPixel ( pixel, [ GRAY, GRAY, GRAY, 255 ] );
};

/**
 * Build a scene with a state that sets the color and two-sided lighting,
 * drawn first, and then a state that sets neither. The second has a square
 * that faces the camera and one that faces away.
 * @returns {Group} The scene.
 */
const buildResetScene = () : Group =>
{
	const scene = new Group();

	// Drawn first. The render graph keeps the states in the order it finds them.
	const first = FlatShading.makeState();
	first.name = "First state, red and two-sided";
	first.addAttribute ( new ColorAttribute ( RED ) );
	first.addAttribute ( new TwoSidedLight ( true ) );
	scene.addChild ( makeSquare ( [ -0.5, 0, 0.5 ], true, first ) );

	// Drawn second, with the shader's defaults.
	const second = FlatShading.makeState();
	second.name = "Second state, with no attributes";
	scene.addChild ( makeSquare ( [ 0.5, 0.5, 0.5 ], true, second ) );
	scene.addChild ( makeSquare ( [ 0.5, -0.5, 0.5 ], false, second ) );

	return scene;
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
		this.beforeAll ( async function ()
		{
			await Device.init();
		} );

		it ( "Should not give a state the values of the state drawn before it", async function ()
		{
			const pixels = await drawScene ( buildResetScene() );

			// The first state's square is red.
			expectPixel ( pixelAt ( pixels, -0.5, 0 ), [ 255, A, A, 255 ] );

			// The second state's square that faces the camera is gray, not red.
			expectGray ( pixelAt ( pixels, 0.5, 0.5 ) );

			// The one that faces away only has the ambient light, because the
			// lighting is one-sided.
			expectPixel ( pixelAt ( pixels, 0.5, -0.5 ), [ A, A, A, 255 ] );

			// The background is the clear color.
			expectPixel ( pixelAt ( pixels, -0.95, 0.95 ), [ 0, 0, 255, 255 ] );
		} );

		it ( "Should draw a later layer in front of an earlier one, even when it's farther away", async function ()
		{
			// Makes a square in front of the camera, with its own color and layer.
			const square = ( center: IVector3, color: IVector4, layer: number ) : Geometry =>
			{
				const state = FlatShading.makeState();
				state.addAttribute ( new ColorAttribute ( color ) );
				state.layer = layer;
				return makeSquare ( center, true, state );
			};

			// Red is the nearest, but it's in the first layer. Green and yellow are
			// in the second layer, where yellow is nearer than green.
			const scene = new Group();
			scene.addChild ( square ( [ 0, 0, 0.2 ], RED, 0 ) );
			scene.addChild ( square ( [ 0.2, 0, 0.8 ], GREEN, 1 ) );
			scene.addChild ( square ( [ 0.4, 0, 0.5 ], YELLOW, 1 ) );

			const pixels = await drawScene ( scene );

			// Only red.
			expectPixel ( pixelAt ( pixels, -0.3, 0 ), [ 255, A, A, 255 ] );

			// Red and green: green is in the later layer.
			expectPixel ( pixelAt ( pixels, -0.1, 0 ), [ A, 255, A, 255 ] );

			// Red, green, and yellow: yellow is in the later layer, and nearer than
			// green in it.
			expectPixel ( pixelAt ( pixels, 0.3, 0 ), [ 255, 255, A, 255 ] );

			// The background is still the clear color.
			expectPixel ( pixelAt ( pixels, -0.95, 0.95 ), [ 0, 0, 255, 255 ] );
		} );

		it ( "Should show a farther transparent shape through a nearer one drawn before it", async function ()
		{
			// Two half-transparent windows that overlap in the middle, and an
			// opaque square in front of the right side. The near red window is
			// added first, so it's drawn before the far green one.
			const build = ( depthWrite: boolean ) : Group =>
			{
				const scene = new Group();
				scene.addChild ( makeSquare ( [ -0.2, 0, 0.3 ], true, makeTransparentState ( [ 1, 0, 0, 0.5 ], depthWrite ) ) );
				scene.addChild ( makeSquare ( [ 0.2, 0, 0.6 ], true, makeTransparentState ( [ 0, 1, 0, 0.5 ], depthWrite ) ) );
				const opaque = FlatShading.makeState();
				opaque.addAttribute ( new ColorAttribute ( YELLOW ) );
				scene.addChild ( makeSquare ( [ 0.6, 0, 0.1 ], true, opaque ) );
				return scene;
			};

			// Without depth writes, green shows where they overlap. Nothing sorts
			// the transparent shapes, so green, drawn last, blends over red, which
			// blends over the blue background. Each lit color has the ambient
			// too. The blending is in linear values.
			const pixels = await drawScene ( build ( false ) );
			expectPixel ( pixelAt ( pixels, 0, 0 ), GREEN_OVER_RED );

			// Only red over the background.
			expectPixel ( pixelAt ( pixels, -0.4, 0 ), RED_OVER_BLUE );

			// The depth test is still done, so the opaque square in front hides
			// the green window, although it's drawn first.
			expectPixel ( pixelAt ( pixels, 0.4, 0 ), [ 255, 255, A, 255 ] );

			// With depth writes, red hides green, as if red were opaque there.
			const written = await drawScene ( build ( true ) );
			expectPixel ( pixelAt ( written, 0, 0 ), RED_OVER_BLUE );
		} );

		it ( "Should draw a transparent shape's back faces and then its front faces", async function ()
		{
			// A thin closed shape: a near face that faces the camera and a far face
			// that faces away, like the front and back of a box.
			const points = [
				-0.4, -0.4, 0.3,   0.4, -0.4, 0.3,   0.4, 0.4, 0.3,   -0.4, 0.4, 0.3,
				-0.4, -0.4, 0.6,   0.4, -0.4, 0.6,   0.4, 0.4, 0.6,   -0.4, 0.4, 0.6,
			];
			const indices = [ 0, 1, 2,   0, 2, 3,   4, 6, 5,   4, 7, 6 ];
			const shape = new Geometry ( {
				points: new Float32Array ( points ),
				primitives: new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( indices ) } ),
			} );

			// The back faces are green and the front faces are red.
			const makeState = ( color: IVector4 ) : State =>
			{
				const state = FlatShading.makeState();
				state.addAttribute ( new ColorAttribute ( color ) );
				return state;
			};
			const back = makeState ( [ 0, 1, 0, 0.5 ] );
			const front = makeState ( [ 1, 0, 0, 0.5 ] );
			const transparent = buildTransparentScene ( { geometry: shape, back, front } );

			// Both sides are at the same depth in the sorted bin, so they're drawn
			// in the builder's order, back faces first.
			const scene = new Group();
			scene.addChild ( transparent );

			// Red over green over the background. The other order would be green
			// over red.
			const pixels = await drawScene ( scene );
			expectPixel ( pixelAt ( pixels, 0, 0 ), RED_OVER_GREEN );

			// Outside the shape is the background.
			expectPixel ( pixelAt ( pixels, -0.95, 0.95 ), [ 0, 0, 255, 255 ] );
		} );

		it ( "Should draw the farthest transparent shape first in a bin sorted back to front", async function ()
		{
			// The near red window and the far green one overlap in the middle.
			// Each is added in both orders, and sorted the same both times.
			const build = ( sort: ( IBinSort | null ), nearFirst: boolean ) : Group =>
			{
				const make = ( center: IVector3, color: IVector4 ) : Geometry =>
				{
					const state = makeTransparentState ( color, false );
					state.binSort = sort;
					return makeSquare ( center, true, state );
				};
				const near = make ( [ -0.2, 0, 0.3 ], [ 1, 0, 0, 0.5 ] );
				const far = make ( [ 0.2, 0, 0.6 ], [ 0, 1, 0, 0.5 ] );
				const scene = new Group();
				for ( const square of ( nearFirst ? [ near, far ] : [ far, near ] ) )
				{
					scene.addChild ( square );
				}
				return scene;
			};

			for ( const nearFirst of [ true, false ] )
			{
				const back = await drawScene ( build ( "back-to-front", nearFirst ) );
				expectPixel ( pixelAt ( back, 0, 0 ), RED_OVER_GREEN );
				const front = await drawScene ( build ( "front-to-back", nearFirst ) );
				expectPixel ( pixelAt ( front, 0, 0 ), GREEN_OVER_RED );
			}

			// Not sorted, they're drawn in the order they were added.
			expectPixel ( pixelAt ( await drawScene ( build ( null, true ) ), 0, 0 ), GREEN_OVER_RED );
			expectPixel ( pixelAt ( await drawScene ( build ( null, false ) ), 0, 0 ), RED_OVER_GREEN );
		} );

		it ( "Should sort by the depth after the shape's transforms", async function ()
		{
			// The red window is made nearest, but moved behind the green one.
			const make = ( center: IVector3, color: IVector4 ) : Geometry =>
			{
				const state = makeTransparentState ( color, false );
				state.binSort = "back-to-front";
				return makeSquare ( center, true, state );
			};
			const moved = new Transform ( [ 1, 0, 0, 0,   0, 1, 0, 0,   0, 0, 1, 0,   0, 0, 0.5, 1 ] );
			moved.addChild ( make ( [ -0.2, 0, 0.3 ], [ 1, 0, 0, 0.5 ] ) );
			const scene = new Group();
			scene.addChild ( make ( [ 0.2, 0, 0.6 ], [ 0, 1, 0, 0.5 ] ) );
			scene.addChild ( moved );

			// Red is now at 0.8, so green is drawn over it.
			const pixels = await drawScene ( scene );
			expectPixel ( pixelAt ( pixels, 0, 0 ), GREEN_OVER_RED );
		} );

		it ( "Should blend in linear values", async function ()
		{
			// Half-transparent white over the blue background is half white,
			// in linear values, which is 188 of 255, not 128.
			const scene = new Group();
			scene.addChild ( makeSquare ( [ 0, 0, 0.5 ], true, makeTransparentState ( [ 1, 1, 1, 0.5 ], false ) ) );
			const pixels = await drawScene ( scene );
			expectPixel ( pixelAt ( pixels, 0, 0 ), [ toPixel ( 0.5 ), toPixel ( 0.5 ), 255, 255 ] );
		} );

		it ( "Should clear to the clear color as it's given, because it's sRGB", async function ()
		{
			const texture = makeTexture ( SIZE );
			const dv = new DrawVisitor ( { texture } );
			dv.clearColor = [ 0.2, 0.4, 0.6, 1 ];
			dv.draw ( new Root(), 1 );
			const pixels = await readPixels ( texture );
			texture.destroy();
			expectPixel ( pixelAt ( pixels, 0, 0 ), [ 51, 102, 153, 255 ] );
		} );

		it ( "Should clear the background when there is nothing to draw", async function ()
		{
			const pixels = await drawScene ( new Group() );
			expectPixel ( pixelAt ( pixels, 0, 0 ), [ 0, 0, 255, 255 ] );
			expectPixel ( pixelAt ( pixels, -0.95, 0.95 ), [ 0, 0, 255, 255 ] );
		} );

		it ( "Should draw each object with its own matrix", async function ()
		{
			// One square, under two transforms that move it left and right.
			const state = FlatShading.makeState();
			state.addAttribute ( new ColorAttribute ( RED ) );
			const square = makeSquare ( [ 0, 0, 0.5 ], true, state );
			const scene = new Group();
			for ( const x of [ -0.5, 0.5 ] )
			{
				const transform = new Transform ( [ 1, 0, 0, 0,   0, 1, 0, 0,   0, 0, 1, 0,   x, 0, 0, 1 ] );
				transform.addChild ( square );
				scene.addChild ( transform );
			}

			const pixels = await drawScene ( scene );
			expectPixel ( pixelAt ( pixels, -0.5, 0 ), [ 255, A, A, 255 ] );
			expectPixel ( pixelAt ( pixels, 0.5, 0 ), [ 255, A, A, 255 ] );

			// Between them, and where the square was before it moved, is the background.
			expectPixel ( pixelAt ( pixels, 0, 0 ), [ 0, 0, 255, 255 ] );
		} );

		it ( "Should draw strips with 16 and 32 bit indices, and without indices", async function ()
		{
			// A square from a triangle strip with 16 bit indices on the left, a
			// line strip with 32 bit indices through the centers of a row of
			// pixels on the right, and a smaller square from a triangle strip
			// without indices below it.
			const y = LINE_Y;
			const geom = new Geometry ( {
				points: new Float32Array ( [
					-0.9, -0.4, 0.5,   -0.1, -0.4, 0.5,   -0.9, 0.4, 0.5,   -0.1, 0.4, 0.5,
					0.1, y, 0.5,   0.5, y, 0.5,   0.9, y, 0.5,
					0.2, -0.9, 0.5,   0.8, -0.9, 0.5,   0.2, -0.6, 0.5,   0.8, -0.6, 0.5 ] ),
				primitives: [
					new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 0, 1, 2, 3 ] ) } ),
					new Indexed ( { topology: "line-strip", indices: new Uint32Array ( [ 4, 5, 6 ] ) } ),
					new Arrays ( { topology: "triangle-strip", first: 7, count: 4 } ),
				],
			} );
			const state = SolidColor.makeState();
			state.addAttribute ( new ColorAttribute ( RED ) );
			geom.state = state;
			const scene = new Group();
			scene.addChild ( geom );

			const info = makeRenderGraphInfo();
			const pixels = await drawScene ( scene, info );
			const red = [ 255, 0, 0, 255 ];
			expectPixel ( pixelAt ( pixels, -0.5, 0 ), red );
			expectPixel ( pixelAt ( pixels, 0.3, y ), red );
			expectPixel ( pixelAt ( pixels, 0.7, y ), red );
			expectPixel ( pixelAt ( pixels, 0.5, -0.75 ), red );
			expectPixel ( pixelAt ( pixels, 0.5, 0 ), [ 0, 0, 255, 255 ] );

			// One shape in three pipelines. Each strip of four makes two
			// triangles, and the strip of three makes two lines.
			expect ( info.numShapes ).to.equal ( 1 );
			expect ( info.numPipelines ).to.equal ( 3 );
			expect ( info.numDrawCalls ).to.equal ( 3 );
			expect ( info.numTriangles ).to.equal ( 4 );
			expect ( info.numLines ).to.equal ( 2 );
			expect ( info.numPoints ).to.equal ( 0 );
		} );

		it ( "Should count each shape once, and each draw call with what it drew", async function ()
		{
			// A geometry with two triangles, two lines, and three points, and
			// a square that's another shape.
			const geom = new Geometry ( {
				points: new Float32Array ( [
					-0.9, -0.9, 0.5,   -0.5, -0.9, 0.5,   -0.5, -0.5, 0.5,   -0.9, -0.5, 0.5,
					0.1, 0.1, 0.5,   0.9, 0.1, 0.5,   0.9, 0.9, 0.5 ] ),
				primitives: [
					new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 0, 1, 2,   0, 2, 3 ] ) } ),
					new Indexed ( { topology: "line-list", indices: new Uint16Array ( [ 4, 5,   5, 6 ] ) } ),
					new Arrays ( { topology: "point-list", first: 4, count: 3 } ),
				],
			} );
			geom.state = SolidColor.makeState();
			const scene = new Group();
			scene.addChild ( geom );
			scene.addChild ( makeSquare ( [ 0.5, -0.5, 0.5 ], true, FlatShading.makeState() ) );

			const info = makeRenderGraphInfo();
			await drawScene ( scene, info );
			expect ( info.numShapes ).to.equal ( 2 );
			expect ( info.numDrawCalls ).to.equal ( 4 );
			expect ( info.numTriangles ).to.equal ( 4 );
			expect ( info.numLines ).to.equal ( 2 );
			expect ( info.numPoints ).to.equal ( 3 );
		} );

		it ( "Should not count the draw calls when told not to, but still count the shapes", async function ()
		{
			const scene = new Group();
			scene.addChild ( makeSquare ( [ 0, 0, 0.5 ], true, FlatShading.makeState() ) );

			const info = makeRenderGraphInfo();
			const pixels = await drawScene ( scene, info, false );
			expect ( info.numShapes ).to.equal ( 1 );
			expect ( info.numDrawCalls ).to.equal ( 0 );
			expect ( info.numTriangles ).to.equal ( 0 );
			expect ( info.numLines ).to.equal ( 0 );
			expect ( info.numPoints ).to.equal ( 0 );

			// It still draws.
			expect ( pixelAt ( pixels, 0, 0 ) ).to.not.deep.equal ( [ 0, 0, 255, 255 ] );
		} );

		it ( "Should draw the edges of a triangle strip, with each triangle facing the camera", async function ()
		{
			// A square from two triangles, as a strip. The diagonal between them
			// goes through the center of the pixel at ( -h, h ), where h is half
			// a pixel. The first point is not in the strip, so without indices
			// the strip starts at the second one.
			const h = ( 1 / SIZE );
			const square = [ 9, 9, 9,   -0.6, -0.6, 0.5,   0.6, -0.6, 0.5,   -0.6, 0.6, 0.5,   0.6, 0.6, 0.5 ];
			const strips = [
				[ "no indices", new Arrays ( { topology: "triangle-strip", first: 1, count: 4 } ) ],
				[ "16-bit indices", new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 1, 2, 3, 4 ] ) } ) ],
				[ "32-bit indices", new Indexed ( { topology: "triangle-strip", indices: new Uint32Array ( [ 1, 2, 3, 4 ] ) } ) ],
			] as const;
			for ( const [ name, primitives ] of strips )
			{
				const geom = new Geometry ( { points: new Float32Array ( square ), primitives } );
				const state = FlatEdges.makeState();
				state.addAttribute ( new ColorAttribute ( DEFAULT_DIFFUSE ) );
				state.addAttribute ( new TwoSidedLight ( false ) );
				geom.state = state;
				const scene = new Group();
				scene.addChild ( geom );
				const info = makeRenderGraphInfo();
				const pixels = await drawScene ( scene, info );

				// The shader reads the strip itself, which is still two triangles.
				expect ( info.numTriangles, name ).to.equal ( 2 );
				expect ( info.numDrawCalls, name ).to.equal ( 1 );

				// Both triangles face the camera, so they're lit: the diffuse gray
				// plus the ambient. One facing away would only have the ambient
				// light.
				for ( const [ x, y ] of [ [ -0.3, -0.3 ], [ 0.3, 0.3 ] ] )
				{
					expect ( pixelAt ( pixels, x, y ), `${name} at ${x}, ${y}` ).to.deep.equal ( [ GRAY, GRAY, GRAY, 255 ] );
				}

				// The diagonal between them, and the outside edges, are darker than
				// the inside, as much as the black edge covers the pixel. Without
				// the edges they would be the same gray.
				const diagonal = pixelAt ( pixels, -h, h );
				expect ( diagonal[0], `${name} diagonal [${diagonal.join ( ", " )}]` ).to.be.below ( toPixel ( 0.6 ) );
				const side = pixelAt ( pixels, 0, -0.6 + h );
				expect ( side[0], `${name} side [${side.join ( ", " )}]` ).to.be.below ( toPixel ( 0.6 ) );

				// Outside the square is the background.
				expectPixel ( pixelAt ( pixels, 0.8, 0.8 ), [ 0, 0, 255, 255 ] );
			}
		} );

		it ( "Should draw a strip with edges like the same triangles in a list, drawing each one once", async function ()
		{
			// Semi-transparent, without depth writes, so a triangle drawn twice
			// would be darker.
			const square = [ 9, 9, 9,   -0.6, -0.6, 0.5,   0.6, -0.6, 0.5,   -0.6, 0.6, 0.5,   0.6, 0.6, 0.5 ];
			const draw = async ( primitives: ( Arrays | Indexed ) ) : Promise < number[] > =>
			{
				const geom = new Geometry ( { points: new Float32Array ( square ), primitives } );
				const state = FlatEdges.makeState();
				state.addAttribute ( new ColorAttribute ( [ 1, 0.5, 0, 0.5 ] ) );
				state.addAttribute ( new Depth ( { write: false } ) );
				geom.state = state;
				const scene = new Group();
				scene.addChild ( geom );
				return Array.from ( ( await drawScene ( scene ) ).data );
			};

			// The strip's triangles, in the order and with the corners that glTF
			// gives them.
			const list = await draw ( new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 1, 2, 3,   2, 4, 3 ] ) } ) );
			const strips = [
				new Arrays ( { topology: "triangle-strip", first: 1, count: 4 } ),
				new Indexed ( { topology: "triangle-strip", indices: new Uint16Array ( [ 1, 2, 3, 4 ] ) } ),
			];
			for ( const strip of strips )
			{
				const pixels = await draw ( strip );
				const different = pixels.filter ( ( value, i ) => ( value !== list[i] ) ).length;
				expect ( different, strip.type ).to.equal ( 0 );
			}
		} );

		it ( "Should draw lines without a state as lines", async function ()
		{
			// A line through the centers of a row of pixels, with no state, so
			// the cull visitor's default state is used.
			const y = LINE_Y;
			const lines = new Geometry ( {
				points: new Float32Array ( [ -0.9, y, 0.5,   0.9, y, 0.5 ] ),
				primitives: new Indexed ( { topology: "line-list", indices: new Uint16Array ( [ 0, 1 ] ) } ),
			} );
			const scene = new Group();
			scene.addChild ( lines );

			// Other tests set the shader's color without a state, so put back
			// its defaults, which the default state uses.
			SolidColor.instance.reset();

			const pixels = await drawScene ( scene );
			const gray = toPixel ( toLinear ( DEFAULT_DIFFUSE[0] ) );
			expectPixel ( pixelAt ( pixels, 0, y ), [ gray, gray, gray, 255 ] );
			expectPixel ( pixelAt ( pixels, 0, 0 ), [ 0, 0, 255, 255 ] );
		} );

		it ( "Should draw a geometry's triangles and lines, with its matrix for both", async function ()
		{
			// A square of triangles on the left, and on the right, the top and
			// bottom of a quad and its diagonal as lines, after the transform
			// moves them right by 0.5. Read as triangles, the line indices would
			// fill the quad. The lines go through the centers of rows of pixels.
			const top = LINE_Y;
			const bottom = -0.40625; // The center of the row 22 from the top.
			const geom = new Geometry ( {
				points: new Float32Array ( [
					-1.4, -0.3, 0.5,   -0.6, -0.3, 0.5,   -0.6, 0.3, 0.5,   -1.4, 0.3, 0.5,
					-0.4, bottom, 0.5,   0.4, bottom, 0.5,   0.4, top, 0.5,   -0.4, top, 0.5 ] ),
				primitives: [
					new Indexed ( { topology: "triangle-list", indices: new Uint16Array ( [ 0, 1, 2,   0, 2, 3 ] ) } ),
					new Indexed ( { topology: "line-list", indices: new Uint16Array ( [ 4, 5,   6, 7,   4, 6 ] ) } ),
				],
			} );
			const state = SolidColor.makeState();
			state.addAttribute ( new ColorAttribute ( RED ) );
			geom.state = state;
			const transform = new Transform ( [ 1, 0, 0, 0,   0, 1, 0, 0,   0, 0, 1, 0,   0.5, 0, 0, 1 ] );
			transform.addChild ( geom );
			const scene = new Group();
			scene.addChild ( transform );

			const pixels = await drawScene ( scene );
			const red = [ 255, 0, 0, 255 ];
			const background = [ 0, 0, 255, 255 ];

			// The square and the lines, where the transform moved them.
			expectPixel ( pixelAt ( pixels, -0.5, 0 ), red );
			expectPixel ( pixelAt ( pixels, 0.5, top ), red );
			expectPixel ( pixelAt ( pixels, 0.5, bottom ), red );

			// Inside the quad, away from the diagonal, isn't filled.
			expectPixel ( pixelAt ( pixels, 0.7, -0.2 ), background );

			// Where the lines would be without the transform.
			expectPixel ( pixelAt ( pixels, 0, top ), background );
		} );

		it ( "Should keep the light direction when the shader resets", function ()
		{
			const shader = FlatShading.instance;
			const original = shader.lightDir;
			try
			{
				shader.lightDir = [ 1, 0, 0, 0 ];
				shader.reset();
				expect ( shader.lightDir ).to.deep.equal ( [ 1, 0, 0, 0 ] );
			}
			finally
			{
				shader.lightDir = original;
			}
		} );

		it ( "Should draw the same after the device is lost and made again", async function ()
		{
			const before = await drawScene ( buildResetScene() );
			const scene = buildResetScene();
			const first = await drawScene ( scene );
			expect ( Array.from ( first.data ) ).to.deep.equal ( Array.from ( before.data ) );

			// The same scene, so its arrays have buffers from the old device.
			await loseDevice();
			await Device.recover();
			const after = await drawScene ( scene );
			expect ( Array.from ( after.data ) ).to.deep.equal ( Array.from ( before.data ) );
			expectPixel ( pixelAt ( after, -0.5, 0 ), [ 255, A, A, 255 ] );
		} );

		it ( "Should draw the same after the shader releases its GPU objects", async function ()
		{
			const before = await drawScene ( buildResetScene() );
			FlatShading.instance.releaseGpuObjects();
			const after = await drawScene ( buildResetScene() );
			expect ( Array.from ( after.data ) ).to.deep.equal ( Array.from ( before.data ) );
			expectPixel ( pixelAt ( after, -0.5, 0 ), [ 255, A, A, 255 ] );
		} );
	} );
};
