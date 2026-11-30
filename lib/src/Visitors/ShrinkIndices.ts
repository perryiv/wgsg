///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Visitor that makes the 32-bit indices in a scene 16 bits wherever they
//	fit, which takes half the memory.
//
//	An array of indices can be shared by primitive lists in more than one
//	geometry. Each array is shrunk once, and all the primitive lists that
//	share it get the same new one, so they still share it. The new array is
//	set like any other, so the reference counts stay right: while the scene
//	is used, the new array is counted instead of the old one, and the old
//	one's GPU buffer is released when nothing else uses it.
//
//	A geometry with at most 65536 points can only use indices that fit, so
//	its indices are shrunk without looking for the largest. Otherwise the
//	largest is found, once for each array.
//
///////////////////////////////////////////////////////////////////////////////

import { Array1 } from "../Arrays";
import { MAX_16_BIT_INDEX, shrinkIndices } from "../Algorithms/Indices";
import { Visitor as BaseClass } from "./Visitor";
import { type IIndexArray, Indexed } from "../Scene/Primitives/Indexed";
import type { Geometry, Node } from "../Scene";


///////////////////////////////////////////////////////////////////////////////
/**
 * Visitor that makes the 32-bit indices in a scene 16 bits wherever they fit.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class ShrinkIndices extends BaseClass
{
	// Each array seen, and what it was replaced with, which is itself when it
	// can't shrink. Primitive lists that share an array then share its
	// replacement.
	readonly #replaced = new Map < IIndexArray, IIndexArray > ();

	// How many arrays were shrunk.
	#numShrunk = 0;

	/**
	 * Construct the class.
	 * @class
	 */
	constructor()
	{
		super();
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Visitors.ShrinkIndices";
	}

	/**
	 * Shrink the indices in the scene.
	 * @param {Node} scene - The scene node.
	 * @returns {number} How many arrays of indices were shrunk.
	 */
	public shrink ( scene: Node ) : number
	{
		this.reset();
		scene.accept ( this );
		const answer = this.#numShrunk;
		this.reset();
		return answer;
	}

	/**
	 * Forget the arrays seen.
	 */
	public reset() : void
	{
		this.#replaced.clear();
		this.#numShrunk = 0;
	}

	/**
	 * Visit the geometry.
	 * @param {Geometry} geom - The geometry to visit.
	 */
	public override visitGeometry ( geom: Geometry ) : void
	{
		super.visitGeometry ( geom );

		// The largest index can't be more than the last point.
		const numPoints = ( ( geom.points?.length ?? 0 ) / 3 );
		const largest = ( ( ( numPoints > 0 ) && ( numPoints <= ( MAX_16_BIT_INDEX + 1 ) ) ) ? ( numPoints - 1 ) : undefined );

		for ( const prims of ( geom.primitives ?? [] ) )
		{
			if ( !( prims instanceof Indexed ) )
			{
				continue;
			}

			// Already 16 bits, or nothing to shrink.
			const indices = prims.indices;
			const values = indices?.values;
			if ( ( !indices ) || ( !values ) || ( values instanceof Uint16Array ) )
			{
				continue;
			}

			// Shrink each array once.
			let next = this.#replaced.get ( indices );
			if ( !next )
			{
				const shrunk = shrinkIndices ( values, largest );
				next = ( ( shrunk === values ) ? indices : new Array1 ( shrunk ) );
				this.#replaced.set ( indices, next );
				if ( next !== indices )
				{
					++this.#numShrunk;
				}
			}

			// Setting it counts the new array instead of the old one, if this
			// primitive list is used.
			if ( next !== indices )
			{
				prims.indices = next;
			}
		}
	}
}
