///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	The primitive class for when there are indices.
//
///////////////////////////////////////////////////////////////////////////////

import { Array1 } from "../../Arrays";
import { replaceReference } from "../../Base";
import { shrinkIndices } from "../../Algorithms/Indices";
import { Draw as DrawVisitor } from "../../Visitors/Draw";
import {
	Base as BaseClass,
	type IForEachIndexCallback,
	type IPrimitivesInput,
} from "./Base";


///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export type IIndexArray = Array1 < Uint32Array | Uint16Array >;
export interface IIndexedPrimitivesInput extends IPrimitivesInput
{
	indices: ( IIndexArray | Uint32Array | Uint16Array | number[] );
}


///////////////////////////////////////////////////////////////////////////////
/**
 * Primitive indexed class.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class Indexed extends BaseClass
{
	#indices: ( IIndexArray | null ) = null;

	/**
	 * Construct the class.
	 * @class
	 * @param {IIndexedInput} [input] - Input for the constructor.
	 * @param {GPUPrimitiveTopology} [input.mode] - The primitive topology mode.
	 * @param {IIndexType} [input.indices] - The
	 */
	constructor ( input?: IIndexedPrimitivesInput )
	{
		// Call this first.
		super ( input );

		const { indices } = ( input ?? {} );

		// Is there input?
		if ( indices )
		{
			this.indices = indices;
		}
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Scene.Primitives.Indexed";
	}

	/**
	 * Reset the indexed primitive list.
	 */
	public override reset() : void
	{
		this.#indices?.reset();
		super.reset();
	}

	/**
	 * Accept the draw-visitor.
	 * @param {DrawVisitor} visitor - The visitor object.
	 */
	public override accept ( visitor: DrawVisitor ): void
	{
		visitor.visitIndexed ( this );
	}

	/**
	 * Get the indices.
	 * @returns {IIndexArray} | null The indices.
	 */
	get indices (): ( IIndexArray | null )
	{
		return this.#indices;
	}

	/**
	 * Set the indices.
	 * These primitives do not know which geometries use them, so call their
	 * dirtyBounds() afterwards. A plain array is copied into one that is 16
	 * bits each if every index fits, and 32 if not. Typed arrays are used
	 * as they are, because they can be shared.
	 * @param {IIndexArray | Uint32Array | Uint16Array | number[] | null} indices The indices.
	 */
	set indices ( indices: ( IIndexArray | Uint32Array | Uint16Array | number[] | null ) )
	{
		// Convert it if we should.
		if ( Array.isArray ( indices ) )
		{
			indices = shrinkIndices ( indices );
		}

		// Wrap it if we should.
		if ( indices instanceof Uint32Array || indices instanceof Uint16Array )
		{
			indices = new Array1 ( indices );
		}

		// Do not copy. These arrays can be shared.
		// If this primitive list is in use then count the new array instead of the old one.
		replaceReference ( ( this.refCount > 0 ), this.#indices, indices );
		this.#indices = indices;
	}

	/**
	 * Called when this primitive list starts being used. So does its array.
	 */
	protected override onFirstRef() : void
	{
		this.#indices?.ref();
	}

	/**
	 * Called when this primitive list is no longer used. Neither is its array,
	 * which releases its GPU buffer if nothing else uses it.
	 */
	protected override onLastUnref() : void
	{
		this.#indices?.unref();
	}

	/**
	 * Get the number of indices.
	 * @returns {number} The number of indices.
	 */
	get numIndices (): number
	{
		const indices = this.#indices;
		return ( indices ? indices.length : 0 );
	}

	/**
	 * Get the index format that a pipeline needs to draw these primitives:
	 * the index type if they're strips, and otherwise undefined.
	 * @returns {GPUIndexFormat | undefined} The index format, or undefined.
	 */
	override get stripIndexFormat (): ( GPUIndexFormat | undefined )
	{
		const { topology } = this;
		const strip = ( ( "line-strip" === topology ) || ( "triangle-strip" === topology ) );
		return ( ( strip && this.#indices?.values ) ? this.indexType : undefined );
	}

	/**
	 * Get the index type.
	 * @returns {GPUIndexFormat} The index type.
	 */
	get indexType (): GPUIndexFormat
	{
		// Shortcut.
		const indices = this.#indices?.values;

		// Handle no indices.
		if ( !indices )
		{
			throw new Error ( "No indices when getting type" );
		}

		// Return the correct type.
		switch ( indices.BYTES_PER_ELEMENT )
		{
			case 2: return "uint16";
			case 4: return "uint32";
			default: throw new Error ( "Unknown index type" );
		}
	}

	/**
	 * Loop through all the indices.
	 * @param {IForEachIndexCallback} func - The function to call for each index.
	 */
	public override forEachIndex ( func: IForEachIndexCallback ) : void
	{
		const indices = this.#indices?.values;

		if ( !indices )
		{
			return;
		}

		const numIndices = indices.length;

		for ( let i = 0; i < numIndices; ++i )
		{
			func ( indices[i], i );
		}
	}

	/**
	 * Return an object used when converting to JSON.
	 * @returns {object} An object used when converting to JSON.
	 */
	public override toJSON() : object
	{
		// Get the base class's JSON.
		const base = super.toJSON();

		// Get the JSON for the indices.
		const values = this.#indices?.values;
		const indices = ( values ? Array.from ( values ) : null );

		// Return the object that represents this class.
		return {
			...base,
			indices: indices
		};
	}
}
