///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test code for the visitor that shrinks the indices in a scene.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { Array1 } from "../../../lib/src/Arrays";
import { Device } from "../../../lib/src/Tools/Device";
import { ShrinkIndices } from "../../../lib/src/Visitors/ShrinkIndices";
import { Arrays, Geometry, Group, type IIndexArray, Indexed } from "../../../lib/src/Scene";


///////////////////////////////////////////////////////////////////////////////
//
//	Helper functions.
//
///////////////////////////////////////////////////////////////////////////////

/**
 * Make a geometry with the number of points and the indices.
 * @param {number} numPoints The number of points.
 * @param {IIndexArray} indices The indices, which can be shared.
 * @returns {Geometry} The geometry.
 */
const makeGeometry = ( numPoints: number, indices: IIndexArray ) : Geometry =>
{
	return new Geometry ( {
		points: new Float32Array ( numPoints * 3 ),
		primitives: new Indexed ( { topology: "triangle-list", indices } ),
	} );
};

/**
 * Get the indices of the geometry's first primitive list.
 * @param {Geometry} geom The geometry.
 * @returns {IIndexArray} The indices.
 */
const getIndices = ( geom: Geometry ) : IIndexArray =>
{
	return ( geom.primitives![0] as Indexed ).indices!;
};

/**
 * Make 32-bit indices.
 * @param {number[]} values The values.
 * @returns {IIndexArray} The indices.
 */
const make32 = ( values: number[] ) : IIndexArray =>
{
	return new Array1 ( new Uint32Array ( values ) );
};

/**
 * See if the GPU buffer was destroyed. Writing to a destroyed buffer is an error.
 * @param {GPUBuffer} buffer The buffer.
 * @returns {Promise<boolean>} True if the buffer was destroyed.
 */
const isDestroyed = async ( buffer: GPUBuffer ) : Promise < boolean > =>
{
	const device = Device.instance.device;
	device.pushErrorScope ( "validation" );
	device.queue.writeBuffer ( buffer, 0, new Uint32Array ( 1 ) );
	return ( null !== ( await device.popErrorScope() ) );
};


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "ShrinkIndices", function ()
	{
		it ( "Should shrink 32-bit indices that fit, and leave the rest", function ()
		{
			const fits = makeGeometry ( 3, make32 ( [ 0, 1, 2 ] ) );
			const big = makeGeometry ( 70000, make32 ( [ 0, 1, 69999 ] ) );
			const already = makeGeometry ( 3, new Array1 ( new Uint16Array ( [ 0, 1, 2 ] ) ) );
			const before = [ fits, big, already ].map ( getIndices );
			const scene = new Group();
			scene.addChild ( fits );
			scene.addChild ( big );
			scene.addChild ( already );

			expect ( new ShrinkIndices().shrink ( scene ) ).to.equal ( 1 );
			expect ( getIndices ( fits ) ).to.not.equal ( before[0] );
			expect ( getIndices ( fits ).values ).to.be.instanceOf ( Uint16Array );
			expect ( Array.from ( getIndices ( fits ).values! ) ).to.deep.equal ( [ 0, 1, 2 ] );
			expect ( getIndices ( big ) ).to.equal ( before[1] );
			expect ( getIndices ( already ) ).to.equal ( before[2] );

			// The old array keeps its values, in case something else uses it.
			expect ( before[0].values ).to.be.instanceOf ( Uint32Array );
		} );

		it ( "Should look for the largest index when a geometry has more than 65536 points", function ()
		{
			const geom = makeGeometry ( 70000, make32 ( [ 0, 1, 65535 ] ) );
			expect ( new ShrinkIndices().shrink ( geom ) ).to.equal ( 1 );
			expect ( getIndices ( geom ).values ).to.be.instanceOf ( Uint16Array );
			expect ( Array.from ( getIndices ( geom ).values! ) ).to.deep.equal ( [ 0, 1, 65535 ] );
		} );

		it ( "Should keep shared arrays shared", function ()
		{
			// One array shared by two geometries, one with more than 65536
			// points, and a primitive list shared by two more.
			const shared = make32 ( [ 0, 1, 2 ] );
			const a = makeGeometry ( 3, shared );
			const b = makeGeometry ( 70000, shared );
			const prims = new Indexed ( { topology: "triangle-list", indices: make32 ( [ 2, 1, 0 ] ) } );
			const c = new Geometry ( { points: new Float32Array ( 9 ), primitives: prims } );
			const d = new Geometry ( { points: new Float32Array ( 9 ), primitives: prims } );
			const scene = new Group();
			[ a, b, c, d ].forEach ( ( geom ) => scene.addChild ( geom ) );

			expect ( new ShrinkIndices().shrink ( scene ) ).to.equal ( 2 );
			expect ( getIndices ( a ) ).to.equal ( getIndices ( b ) );
			expect ( getIndices ( a ).values ).to.be.instanceOf ( Uint16Array );
			expect ( getIndices ( c ) ).to.equal ( getIndices ( d ) );
			expect ( getIndices ( c ).values ).to.be.instanceOf ( Uint16Array );
		} );

		it ( "Should count the new arrays instead of the old ones when the scene is used", function ()
		{
			const shared = make32 ( [ 0, 1, 2 ] );
			const a = makeGeometry ( 3, shared );
			const b = makeGeometry ( 3, shared );
			const scene = new Group();
			scene.addChild ( a );
			scene.addChild ( b );
			scene.ref();
			expect ( shared.refCount ).to.equal ( 2 );

			new ShrinkIndices().shrink ( scene );
			const next = getIndices ( a );
			expect ( next.refCount ).to.equal ( 2 );
			expect ( shared.refCount ).to.equal ( 0 );

			scene.unref();
			expect ( next.refCount ).to.equal ( 0 );
		} );

		it ( "Should leave the old array counted by what is not in the scene", function ()
		{
			// A geometry in another scene, also used, shares the array.
			const shared = make32 ( [ 0, 1, 2 ] );
			const inside = makeGeometry ( 3, shared );
			const outside = makeGeometry ( 3, shared );
			const scene = new Group();
			scene.addChild ( inside );
			const other = new Group();
			other.addChild ( outside );
			scene.ref();
			other.ref();
			expect ( shared.refCount ).to.equal ( 2 );

			new ShrinkIndices().shrink ( scene );
			expect ( getIndices ( inside ).refCount ).to.equal ( 1 );
			expect ( getIndices ( outside ) ).to.equal ( shared );
			expect ( shared.refCount ).to.equal ( 1 );
		} );

		it ( "Should not count arrays when the scene is not used", function ()
		{
			const shared = make32 ( [ 0, 1, 2 ] );
			const geom = makeGeometry ( 3, shared );
			new ShrinkIndices().shrink ( geom );
			expect ( getIndices ( geom ).refCount ).to.equal ( 0 );
			expect ( shared.refCount ).to.equal ( 0 );
		} );

		it ( "Should release the old GPU buffer when nothing uses it any more", async function ()
		{
			if ( !Device.valid )
			{
				this.skip();
			}
			const shared = make32 ( [ 0, 1, 2 ] );
			const geom = makeGeometry ( 3, shared );
			geom.ref();
			const buffer = shared.buffer!;
			expect ( await isDestroyed ( buffer ) ).to.be.false;
			new ShrinkIndices().shrink ( geom );
			expect ( await isDestroyed ( buffer ) ).to.be.true;
			geom.unref();
		} );

		it ( "Should skip what has no indices, and be ready to use again", function ()
		{
			const scene = new Group();
			scene.addChild ( new Geometry ( { points: new Float32Array ( 9 ), primitives: new Arrays ( { topology: "triangle-list", first: 0, count: 3 } ) } ) );
			scene.addChild ( new Geometry() );
			scene.addChild ( makeGeometry ( 3, make32 ( [ 0, 1, 2 ] ) ) );
			const visitor = new ShrinkIndices();
			expect ( visitor.shrink ( scene ) ).to.equal ( 1 );
			expect ( visitor.shrink ( scene ) ).to.equal ( 0 ); // Nothing left to shrink.
		} );
	} );
}
