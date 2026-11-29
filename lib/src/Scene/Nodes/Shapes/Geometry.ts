///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	General geometry class.
//
///////////////////////////////////////////////////////////////////////////////

import { Array1 } from "../../../Arrays";
import { replaceReference } from "../../../Base";
import { Arrays, Indexed } from "../../Primitives";
import { Box } from "../../../Math";
import { getNumElements } from "../../../Tools";
import { Shape } from "./Shape";
import { Visitor } from "../../../Visitors";
import type { INodeConstructorInput } from "../Node";


///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export type IPointData     = Array1 < Float32Array >;
export type INormalData    = Array1 < Float32Array >;
export type IColorData     = Array1 < Float32Array >;
export type ITexCoordData  = Array1 < Float32Array >;
export type IPrimitiveList = Indexed | Arrays;
export interface IGeometryConstructorInput extends INodeConstructorInput
{
	points?:     ( IPointData     | Float32Array | number[] | null );
	normals?:    ( INormalData    | Float32Array | number[] | null );
	colors?:     ( IColorData     | Float32Array | number[] | null );
	texCoords?:  ( ITexCoordData  | Float32Array | number[] | null );
	primitives?: ( IPrimitiveList | IPrimitiveList[] | null );
}


///////////////////////////////////////////////////////////////////////////////
/**
 * Geometry class.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class Geometry extends Shape
{
	#points:     ( IPointData       | null ) = null;
	#normals:    ( INormalData      | null ) = null;
	#colors:     ( IColorData       | null ) = null;
	#texCoords:  ( ITexCoordData    | null ) = null;
	#primitives: ( IPrimitiveList[] | null ) = null;
	#box: Box = new Box();

	/**
	 * Construct the class.
	 * @class
	 * @param {IGeometryConstructorInput} [input] - The input for the node.
	 */
	constructor ( input?: IGeometryConstructorInput )
	{
		super ( input );

		const { points, normals, colors, texCoords, primitives } = ( input ?? {} );

		if ( points )
		{
			this.points = points;
		}

		if ( normals )
		{
			this.normals = normals;
		}

		if ( colors )
		{
			this.colors = colors;
		}

		if ( texCoords )
		{
			this.texCoords = texCoords;
		}

		if ( primitives )
		{
			this.primitives = primitives;
		}
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Scene.Nodes.Shapes.Geometry";
	}

	/**
	 * Accept the visitor.
	 * @param {Visitor} visitor - The visitor object.
	 */
	public override accept ( visitor: Visitor ): void
	{
		visitor.visitGeometry ( this );
	}

	/**
	 * Get the bounding box of this node.
	 * @returns {Box} The bounding box of this node.
	 */
	protected override getBoundingBox() : Box
	{
		// Return the bounding box if it is valid.
		if ( true === this.#box.valid )
		{
			return this.#box;
		}

		// Calculate the bounding box.
		const answer = this.calculateBoundingBox();

		// If it's invalid then don't store it.
		if ( false === answer.valid )
		{
			return answer;
		}

		// If we get to here then save the answer for next time.
		this.#box = answer;

		// Return the answer.
		return answer;
	}

	/**
	 * Calculate the bounding box of this node.
	 * @returns {Box} The bounding box of this node.
	 */
	protected calculateBoundingBox() : Box
	{
		// Make a new bounds.
		const answer = new Box();

		// Note: Do not check the ADDS_TO_BOUNDS flag here because that only
		// matters when deciding to add this bounds to another one.

		// Get the points.
		const points = this.#points?.values;

		// Handle when there are no points.
		if ( ( !points ) || ( points.length <= 0 ) )
		{
			return answer;
		}

		// Get the primitives.
		const primitives = this.#primitives;

		// Handle when there are no primitives.
		if ( ( !primitives ) || ( primitives.length <= 0 ) )
		{
			return answer;
		}

		// Loop through the primitives to grow the box.
		primitives.forEach ( ( pl: IPrimitiveList ) =>
		{
			// Loop through the indices used by this primitive list.
			pl.forEachIndex ( ( index: number ) =>
			{
				answer.growByPoint ( [
					points[( index * 3 )    ],
					points[( index * 3 ) + 1],
					points[( index * 3 ) + 2]
				] );
			} );
		} );

		// Return the answer.
		return answer;
	}

	/**
	 * Dirty the bounds of this node. Setting the points or primitives does
	 * this. Call it after changing them some other way, like setting the
	 * values of the points or indices, changing the first or count of the
	 * primitives, or changing the values in place.
	 */
	public override dirtyBounds (): void
	{
		// Make a new invalid box.
		this.#box = new Box();

		// Let the parents know that their bounding boxes are now invalid.
		this.forEachParent ( ( parent ) =>
		{
			parent.dirtyBounds();
		} );
	}

	/**
	 * Get the points.
	 * @returns {IPointData | null} Points for this geometry.
	 */
	public get points() : IPointData | null
	{
		// Do not return a copy. These arrays can be shared.
		return this.#points;
	}

	/**
	 * Set the points.
	 * @param {IPointData | Float32Array | null} points - Points for this geometry.
	 */
	public set points ( points: ( IPointData | Float32Array | number[] | null ) )
	{
		// Convert it if we should.
		if ( Array.isArray ( points ) )
		{
			points = new Float32Array ( points );
		}

		// Wrap it if we should.
		if ( points instanceof Float32Array )
		{
			points = new Array1 ( points );
		}

		// Do not make a copy. These arrays can be shared.
		// If this geometry is in use then count the new array instead of the old one.
		replaceReference ( ( this.refCount > 0 ), this.#points, points );
		this.#points = points;

		// The bounds come from the points.
		this.dirtyBounds();
	}

	/**
	 * Get the normal vectors.
	 * @returns {INormalData | null} Normal vectors for this geometry.
	 */
	public get normals() : ( INormalData | null )
	{
		// Do not return a copy. These arrays can be shared.
		return this.#normals;
	}

	/**
	 * Set the normals.
	 * @param {INormalData | Float32Array | null} normals - Normal vectors for this geometry.
	 */
	public set normals ( normals: ( INormalData | Float32Array | number[] | null ) )
	{
		// Convert it if we should.
		if ( Array.isArray ( normals ) )
		{
			normals = new Float32Array ( normals );
		}

		// Wrap it if we should.
		if ( normals instanceof Float32Array )
		{
			normals = new Array1 ( normals );
		}

		// Do not make a copy. These arrays can be shared.
		// If this geometry is in use then count the new array instead of the old one.
		replaceReference ( ( this.refCount > 0 ), this.#normals, normals );
		this.#normals = normals;
	}

	/**
	 * Get the colors. There are four for each point: red, green, blue, and
	 * alpha, and they are linear, like the material's colors. When there is
	 * one for each point, they multiply the material's ambient and diffuse
	 * colors.
	 * @returns {IColorData | null} Colors for this geometry.
	 */
	public get colors() : ( IColorData | null )
	{
		// Do not return a copy. These arrays can be shared.
		return this.#colors;
	}

	/**
	 * Set the colors.
	 * @param {IColorData | Float32Array | null} colors - Colors for this geometry.
	 */
	public set colors ( colors: ( IColorData | Float32Array | number[] | null ) )
	{
		// Convert it if we should.
		if ( Array.isArray ( colors ) )
		{
			colors = new Float32Array ( colors );
		}

		// Wrap it if we should.
		if ( colors instanceof Float32Array )
		{
			colors = new Array1 ( colors );
		}

		// Do not make a copy. These arrays can be shared.
		// If this geometry is in use then count the new array instead of the old one.
		replaceReference ( ( this.refCount > 0 ), this.#colors, colors );
		this.#colors = colors;
	}

	/**
	 * See if there is a color for each point, so that they can be drawn.
	 * @returns {boolean} Whether there are vertex colors.
	 */
	public get hasVertexColors() : boolean
	{
		const numPoints = ( ( this.#points?.values?.length ?? 0 ) / 3 );
		const numColors = ( ( this.#colors?.values?.length ?? 0 ) / 4 );
		return ( ( numPoints > 0 ) && ( numColors === numPoints ) );
	}

	/**
	 * See if there are texture coordinates for each point, two numbers (u and
	 * v) each, so that textures can be drawn on it.
	 * @returns {boolean} Whether there are texture coordinates.
	 */
	public get hasTexCoords() : boolean
	{
		const numPoints = ( ( this.#points?.values?.length ?? 0 ) / 3 );
		const numTexCoords = ( ( this.#texCoords?.values?.length ?? 0 ) / 2 );
		return ( ( numPoints > 0 ) && ( numTexCoords === numPoints ) );
	}

	/**
	 * Get the texture coordinates.
	 * @returns {ITexCoordData | null} Texture coordinates for this geometry.
	 */
	public get texCoords() : ( ITexCoordData | null )
	{
		// Do not return a copy. These arrays can be shared.
		return this.#texCoords;
	}

	/**
	 * Set the texture coordinates.
	 * @param {ITexCoordData | Float32Array | null} texCoords - Texture coordinates for this geometry.
	 */
	public set texCoords ( texCoords: ( ITexCoordData | Float32Array | number[] | null ) )
	{
		// Convert it if we should.
		if ( Array.isArray ( texCoords ) )
		{
			texCoords = new Float32Array ( texCoords );
		}

		// Wrap it if we should.
		if ( texCoords instanceof Float32Array )
		{
			texCoords = new Array1 ( texCoords );
		}

		// Do not make a copy. These arrays can be shared.
		// If this geometry is in use then count the new array instead of the old one.
		replaceReference ( ( this.refCount > 0 ), this.#texCoords, texCoords );
		this.#texCoords = texCoords;
	}

	/**
	 * Get the primitives.
	 * @returns {IPrimitiveList[] | null} The primitives for this geometry.
	 */
	public get primitives() : ( IPrimitiveList[] | null )
	{
		// Do not return a copy. These arrays can be shared.
		return this.#primitives;
	}

	/**
	 * Set the primitives.
	 * @param {IPrimitiveList | IPrimitiveList[] | null} primitives - The primitives for this geometry.
	 */
	public set primitives ( primitives: ( IPrimitiveList | IPrimitiveList[] | null ) )
	{
		// If we were given a single primitive then make it an array.
		if ( ( primitives instanceof Indexed ) || ( primitives instanceof Arrays ) )
		{
			primitives = [ primitives ];
		}

		// If this geometry is in use then count the new primitives and stop
		// counting the old ones. Do the new ones first in case some are the same.
		if ( this.refCount > 0 )
		{
			primitives?.forEach ( ( primitive ) => { primitive.ref(); } );
			this.#primitives?.forEach ( ( primitive ) => { primitive.unref(); } );
		}

		// Do not make a copy. These arrays can be shared.
		this.#primitives = primitives;

		// The bounds come from the points that the primitives use.
		this.dirtyBounds();
	}

	/**
	 * Call the given function once for each topology that the primitives
	 * have, in the order they first appear. Most geometries have one. Strips
	 * drawn with indices also need their index format, so each topology and
	 * index format is a separate one.
	 * @param {Function} func - The function to call with the topology and
	 * the index format, which is undefined unless they're strips with indices.
	 */
	public forEachTopology ( func: ( topology: GPUPrimitiveTopology, stripIndexFormat: ( GPUIndexFormat | undefined ) ) => void ) : void
	{
		const primitives = this.#primitives;
		if ( !primitives )
		{
			return;
		}

		const count = primitives.length;
		for ( let i = 0; i < count; ++i )
		{
			// Skip it if a primitive list before it has the same topology and
			// index format.
			const { topology, stripIndexFormat } = primitives[i];
			let seen = false;
			for ( let j = 0; j < i; ++j )
			{
				const other = primitives[j];
				if ( ( topology === other.topology ) && ( stripIndexFormat === other.stripIndexFormat ) )
				{
					seen = true;
					break;
				}
			}
			if ( !seen )
			{
				func ( topology, stripIndexFormat );
			}
		}
	}

	/**
	 * Called when this geometry starts being used. So do its state, arrays,
	 * and primitives.
	 */
	protected override onFirstRef() : void
	{
		super.onFirstRef();
		this.#points?.ref();
		this.#normals?.ref();
		this.#colors?.ref();
		this.#texCoords?.ref();
		this.#primitives?.forEach ( ( primitive ) => { primitive.ref(); } );
	}

	/**
	 * Called when this geometry is no longer used. Neither are its state,
	 * arrays, and primitives, which releases their GPU resources if nothing
	 * else uses them.
	 */
	protected override onLastUnref() : void
	{
		this.#points?.unref();
		this.#normals?.unref();
		this.#colors?.unref();
		this.#texCoords?.unref();
		this.#primitives?.forEach ( ( primitive ) => { primitive.unref(); } );
		super.onLastUnref();
	}

	/**
	 * Get the primitive list at the given index. It throws if it does not exist.
	 * @param {number} index - The index.
	 * @returns {IPrimitiveList} The primitive list at the given index.
	 */
	public getPrimitiveList ( index: Readonly<number> ) : IPrimitiveList
	{
		const primitives = this.primitives;
		if ( !primitives || index < 0 || index >= primitives.length )
		{
			throw new Error ( `Primitive at index ${index} does not exist` );
		}
		return primitives[index];
	}

	/**
	 * Get the number of points.
	 * @returns {number} The number of points in this geometry.
	 */
	public get numPoints() : number
	{
		return getNumElements ( this.points, 3 );
	}

	/**
	 * Get the number of normals.
	 * @returns {number} The number of normals in this geometry.
	 */
	public get numNormals() : number
	{
		return getNumElements ( this.normals, 3 );
	}

	/**
	 * Get the number of colors.
	 * @returns {number} The number of colors in this geometry.
	 */
	public get numColors() : number
	{
		return getNumElements ( this.colors, 4 );
	}

	/**
	 * Get the number of texture coordinates.
	 * @returns {number} The number of texture coordinates in this geometry.
	 */
	public get numTexCoords() : number
	{
		return getNumElements ( this.texCoords, 2 );
	}

	/**
	 * Get the number of primitives.
	 * @returns {number} The number of primitives in this geometry.
	 */
	public get numPrimitives() : number
	{
		const primitives = this.primitives;
		return ( primitives ? primitives.length : 0 );
	}

	/**
	 * Update this node.
	 */
	public override update() : void
	{
		// There is nothing to do here.
	}

	/**
	 * Return an object used when converting to JSON.
	 * @param {boolean} includeArrays - Whether to include the arrays in the JSON.
	 * @returns {object} An object used when converting to JSON.
	 */
	public override toJSON ( includeArrays = true ) : object
	{
		// Get the base class's JSON.
		const base = super.toJSON();

		// If we are not supposed to include the arrays then we are done.
		if ( false === includeArrays )
		{
			return base;
		}

		// Shortcuts.
		const points     = this.#points?.values;
		const normals    = this.#normals?.values;
		const colors     = this.#colors?.values;
		const texCoords  = this.#texCoords?.values;
		const primitives = this.#primitives;

		// Get the JSON for the primitives.
		const pj = primitives?.map ( ( pl ) => pl.toJSON() );

		// Return the object that represents this class.
		return {
			...base,
			...( points    && { points:    Array.from ( points    ) } ),
			...( normals   && { normals:   Array.from ( normals   ) } ),
			...( colors    && { colors:    Array.from ( colors    ) } ),
			...( texCoords && { texCoords: Array.from ( texCoords ) } ),
			...( pj && { primitives: pj } ),
		};
	}
}
