///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Make arrays of indices as small as they can be. WebGPU draws with 16-bit
//	or 32-bit indices, and 16 bits take half the memory, so they're used
//	whenever every index fits. There are no 8-bit indices in WebGPU.
//
//	The code that makes indices usually knows the largest one, or a number
//	at least as large, like the number of vertices less one. Passing it
//	saves looking through the indices for the largest.
//
///////////////////////////////////////////////////////////////////////////////

import { DEVELOPER_BUILD } from "../Tools/Environment";


///////////////////////////////////////////////////////////////////////////////
//
//	Constants and types.
//
///////////////////////////////////////////////////////////////////////////////

// The largest index that fits in 16 bits.
export const MAX_16_BIT_INDEX = 65535;

// The indices, 16 or 32 bits each.
export type IIndices = ( Uint16Array | Uint32Array );


///////////////////////////////////////////////////////////////////////////////
/**
 * Find the largest index, making sure each one is a whole number that is 0
 * or more.
 * @param {ArrayLike<number>} indices The indices.
 * @returns {number} The largest, or 0 when there are none.
 */
///////////////////////////////////////////////////////////////////////////////

export const getLargestIndex = ( indices: ArrayLike<number> ) : number =>
{
	let largest = 0;
	const { length } = indices;
	for ( let i = 0; i < length; ++i )
	{
		const index = indices[i];
		if ( ( false === Number.isInteger ( index ) ) || ( index < 0 ) )
		{
			throw new RangeError ( `Invalid index ${index} at ${i}` );
		}
		largest = Math.max ( largest, index );
	}
	return largest;
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Make sure the largest index given is a whole number that is 0 or more.
 * In a developer build, also make sure that no index is larger.
 * @param {ArrayLike<number>} indices The indices.
 * @param {number} largest The largest index given.
 */
///////////////////////////////////////////////////////////////////////////////

const checkLargest = ( indices: ArrayLike<number>, largest: number ) : void =>
{
	if ( ( false === Number.isSafeInteger ( largest ) ) || ( largest < 0 ) )
	{
		throw new RangeError ( `Invalid largest index ${largest}` );
	}
	if ( DEVELOPER_BUILD )
	{
		const actual = getLargestIndex ( indices );
		if ( actual > largest )
		{
			throw new RangeError ( `The largest index is ${actual}, not ${largest} or less` );
		}
	}
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Make an array for indices, 16 bits each if every index will fit.
 * @param {number} count How many indices.
 * @param {number} largest The largest index there will be, or a number at
 * least as large.
 * @returns {IIndices} The array, filled with zeros.
 */
///////////////////////////////////////////////////////////////////////////////

export const makeIndices = ( count: number, largest: number ) : IIndices =>
{
	if ( ( false === Number.isSafeInteger ( count ) ) || ( count < 0 ) )
	{
		throw new RangeError ( `Invalid number of indices ${count}` );
	}
	if ( ( false === Number.isSafeInteger ( largest ) ) || ( largest < 0 ) )
	{
		throw new RangeError ( `Invalid largest index ${largest}` );
	}
	return ( ( largest <= MAX_16_BIT_INDEX ) ? new Uint16Array ( count ) : new Uint32Array ( count ) );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Make the indices 16 bits each if every one fits. A typed array is
 * returned as it is when it's already 16 bits, or has an index that needs
 * 32. Otherwise the answer is a new 16-bit copy. A plain array always gives
 * a new typed array, 16 bits if every index fits and 32 if not.
 * @param {IIndices | number[]} indices The indices.
 * @param {number} [largest] The largest index, or a number at least as
 * large, like the number of vertices less one. When it's not given, the
 * indices are searched for it. A developer build checks it.
 * @returns {IIndices} The indices.
 */
///////////////////////////////////////////////////////////////////////////////

export const shrinkIndices = ( indices: ( IIndices | readonly number[] ), largest?: number ) : IIndices =>
{
	// A typed array that is already as small as it can be.
	if ( indices instanceof Uint16Array )
	{
		return indices;
	}

	// Find or check the largest.
	if ( undefined === largest )
	{
		largest = getLargestIndex ( indices );
	}
	else
	{
		checkLargest ( indices, largest );
	}

	// Make the answer.
	if ( largest <= MAX_16_BIT_INDEX )
	{
		return new Uint16Array ( indices );
	}
	return ( ( indices instanceof Uint32Array ) ? indices : new Uint32Array ( indices ) );
};
