///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test code for the render graph.
//
///////////////////////////////////////////////////////////////////////////////

import { Device } from "../../../lib/src/Tools/Device";
import { getPixel, makeTexture, readPixels } from "../Helpers/Pixels";
import { expect } from "chai";
import { needsPage } from "../Helpers/Page";
import { IDENTITY_MATRIX } from "../../../lib/src/Math/Constants";
import { SolidColor } from "../../../lib/src/Shaders/SolidColor";
import {
	Group,
	Shape,
	SphereNode as Sphere,
	State,
} from "../../../lib/src/Scene";
import {
	Bin,
	Layer,
	makeRenderGraphInfo,
	Pipeline,
	ProjMatrixGroup,
	Root,
	StateGroup,
} from "../../../lib/src/Render";
import {
	Cull as CullVisitor,
	Draw as DrawVisitor,
} from "../../../lib/src/Visitors";


///////////////////////////////////////////////////////////////////////////////
//
//	Build a scene for testing.
//
///////////////////////////////////////////////////////////////////////////////

const SIZE = 16;

function buildScene ()
{
	const root = new Group();
	root.state = new State ( {
		name: "State for test scene that contains four spheres",
		shader: SolidColor.instance
	} );
	root.addChild ( new Sphere ( { center: [ 0, 0, 0 ], radius: 1 } ) );
	root.addChild ( new Sphere ( { center: [ 2, 0, 0 ], radius: 1 } ) );
	root.addChild ( new Sphere ( { center: [ 4, 0, 0 ], radius: 1 } ) );
	root.addChild ( new Sphere ( { center: [ 6, 0, 0 ], radius: 1 } ) );
	return root;
}


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	let scene: ( Group | null ) = null;
	let cv: ( CullVisitor | null ) = null;
	const root = new Root();

	describe ( "Render Graph", function ()
	{
		this.beforeAll ( async function ()
		{
			await Device.init();
		} );

		it ( "Cull visitor has expected properties", function ()
		{
			cv = new CullVisitor ( { root } );
			cv.renderGraphInfo = makeRenderGraphInfo();

			expect ( cv ).to.exist;
			expect ( cv instanceof CullVisitor ).to.be.true;
			expect ( cv.defaultState ).to.exist;
			expect ( cv.defaultState instanceof State ).to.be.true;
			expect ( cv.defaultState.name ).to.be.equal ( "Cull visitor default state" );
			expect ( cv.defaultState.layer ).to.be.equal ( 0 );
			expect ( cv.defaultState.bin ).to.be.equal ( 0 );
			expect ( cv.defaultState.apply ).to.not.be.undefined;
			expect ( cv.defaultState.reset ).to.not.be.undefined;
			expect ( cv.defaultState.shader ).to.exist;
			expect ( cv.defaultState.shader instanceof SolidColor ).to.be.true;
		} );

		it ( "Can build and cull the scene", function ()
		{
			cv = cv!;

			expect ( scene ).to.be.null;
			expect ( cv ).to.exist;
			expect ( cv instanceof CullVisitor ).to.be.true;

			scene = buildScene();
			scene.accept ( cv );
		} );

		it ( "The render graph has the expected structure", function ()
		{
			expect ( scene ).to.be.instanceof ( Group );
			scene = scene!;

			expect ( root.numLayers ).to.be.equal ( 1 );

			cv = cv!;
			const info = cv?.renderGraphInfo;

			const layer = root.getLayer ( info, 0 );
			expect ( layer instanceof Layer ).to.be.true;
			expect ( layer.numBins ).to.be.equal ( 1 );

			const bin = layer.getBin ( info, 0 );
			expect ( bin instanceof Bin ).to.be.true;
			expect ( bin.numPipelines ).to.be.equal ( 1 );

			const { state } = scene;
			expect ( state ).to.exist;
			expect ( state instanceof State ).to.be.true;

			const { shader } = state!;
			expect ( shader ).to.exist;
			expect ( shader instanceof SolidColor ).to.be.true;

			const pipeline = bin.getPipeline ( info, state!, { topology: "triangle-list" } );
			expect ( pipeline instanceof Pipeline ).to.be.true;
			expect ( pipeline.numProjMatrices ).to.be.equal ( 1 );

			const pmg = pipeline.getProjMatrixGroup ( info, IDENTITY_MATRIX );
			expect ( pmg instanceof ProjMatrixGroup ).to.be.true;
			expect ( pmg.numStateGroups ).to.be.equal ( 1 );
			expect ( pmg.matrix instanceof Array ).to.be.true;
			expect ( pmg.matrix.length ).to.be.equal ( 16 );
			expect ( pmg.matrix ).to.be.deep.equal ( IDENTITY_MATRIX );

			// The shapes are not under a transform, so they share one matrix.
			expect ( root.numMatrices ).to.be.equal ( 1 );
			expect ( Array.from ( root.getMatrix ( 0 ) ) ).to.be.deep.equal ( IDENTITY_MATRIX );

			pmg.forEachStateGroup ( ( sg: StateGroup ) =>
			{
				expect ( sg.numShapes ).to.be.equal ( 4 );

				sg.forEachShape ( ( shape: Shape, index: number, matrix: number ) =>
				{
					expect ( matrix ).to.be.equal ( 0 );

					expect ( index ).to.be.greaterThanOrEqual ( 0 );
					expect ( index ).to.be.lessThan ( 4 );

					expect ( "object" === ( typeof shape ) ).to.be.true;
					expect ( shape instanceof Sphere ).to.be.true;

					const sphere = ( shape as Sphere );
					expect ( sphere.radius ).to.be.equal ( 1 );
					expect ( sphere.center ).to.be.deep.equal ( [ index * 2, 0, 0 ] );
				} );
			} );
		} );

		it ( "Can draw the scene", function ()
		{
			needsPage ( this );
			expect ( Device.instance instanceof Device ).to.be.true;

			const canvas = document.createElement ( "canvas" );
			const context = Device.instance.getConfiguredContext ( canvas );

			const dv = new DrawVisitor ( { context } );
			dv.draw ( root, 1 );
		} );

		it ( "Can draw the scene into a texture and read the pixels", async function ()
		{
			const texture = makeTexture ( SIZE );
			const dv = new DrawVisitor ( { texture } );
			expect ( dv.texture ).to.equal ( texture );
			dv.clearColor = [ 0, 0, 1, 1 ];
			dv.draw ( root, 1 );

			// The sphere at the origin covers the middle. Its color is gray, and
			// the corners are the blue clear color.
			const pixels = await readPixels ( texture );
			const middle = getPixel ( pixels, ( SIZE / 2 ), ( SIZE / 2 ) );
			expect ( middle ).to.not.deep.equal ( [ 0, 0, 255, 255 ] );
			expect ( getPixel ( pixels, 0, 0 ) ).to.deep.equal ( [ 0, 0, 255, 255 ] );
			texture.destroy();
		} );

		it ( "Should reject a texture it can't render into", function ()
		{
			const { device, preferredFormat } = Device.instance;
			const noUsage = device.createTexture ( {
				size: [ SIZE, SIZE ],
				format: preferredFormat,
				usage: GPUTextureUsage.COPY_SRC,
			} );
			expect ( () => new DrawVisitor ( { texture: noUsage } ) ).to.throw ( "does not have RENDER_ATTACHMENT usage" );
			noUsage.destroy();

			const otherFormat = ( ( "rgba8unorm" === preferredFormat ) ? "bgra8unorm" : "rgba8unorm" );
			const wrongFormat = device.createTexture ( {
				size: [ SIZE, SIZE ],
				format: otherFormat,
				usage: GPUTextureUsage.RENDER_ATTACHMENT,
			} );
			const dv = new DrawVisitor ( { texture: wrongFormat } );
			expect ( () => dv.draw ( root, 1 ) ).to.throw ( `has format ${otherFormat} but the shaders use ${preferredFormat}` );
			wrongFormat.destroy();
		} );
	} );
};
