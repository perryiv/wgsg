///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Scenes made in code, so the demo has something to show without a file.
//
///////////////////////////////////////////////////////////////////////////////

import { buildSceneSpheres } from "./Functions";
import {
	ColorAttribute,
	FlatShading,
	Geometry,
	Indexed,
	type IVector3,
	Node,
	PhongShading,
	TwoSidedLight,
} from "../../../lib/src";


///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export interface IScene
{
	name: string;          // What the user sees, and how it's found.
	build: () => Node;
	developer?: boolean;   // Only listed when the developer controls are shown.
}


///////////////////////////////////////////////////////////////////////////////
//
//	Return the color for the value, which is in the range [ 0, 1 ], going from
//	blue through cyan, green and yellow to red.
//
///////////////////////////////////////////////////////////////////////////////

const COLOR_MAP: IVector3[] = [
	[ 0.10, 0.20, 0.70 ],
	[ 0.10, 0.70, 0.80 ],
	[ 0.20, 0.75, 0.25 ],
	[ 0.95, 0.85, 0.20 ],
	[ 0.85, 0.20, 0.15 ],
];

const getMapColor = ( value: number ) : IVector3 =>
{
	const last = ( COLOR_MAP.length - 1 );
	const scaled = ( Math.min ( Math.max ( value, 0 ), 1 ) * last );
	const i = Math.min ( Math.floor ( scaled ), ( last - 1 ) );
	const t = ( scaled - i );
	const a = COLOR_MAP[i];
	const b = COLOR_MAP[i + 1];
	return [
		a[0] + ( ( b[0] - a[0] ) * t ),
		a[1] + ( ( b[1] - a[1] ) * t ),
		a[2] + ( ( b[2] - a[2] ) * t ),
	];
};


///////////////////////////////////////////////////////////////////////////////
//
//	Make a surface whose height is a ripple, like a drop falling into water,
//	on top of a gentle wave. It's colored by height, with vertex colors.
//
///////////////////////////////////////////////////////////////////////////////

export const buildSceneTrigSurface = () : Node =>
{
	// The height at the point (x, z), both in the range [ -1, 1 ].
	const height = ( x: number, z: number ) : number =>
	{
		const r = Math.sqrt ( ( x * x ) + ( z * z ) );
		const ripple = ( 0.25 * Math.cos ( 12 * r ) * Math.exp ( -2.5 * r * r ) );
		const wave = ( 0.05 * Math.sin ( 4 * x ) * Math.cos ( 4 * z ) );
		return ( ripple + wave );
	};

	// The number of points along each side.
	const n = 201;
	const numPoints = ( n * n );

	const points  = new Float32Array ( numPoints * 3 );
	const normals = new Float32Array ( numPoints * 3 );
	const colors  = new Float32Array ( numPoints * 4 );

	// Make the points and normals, and find the range of the heights.
	const h = 1e-3;
	let minY = Infinity;
	let maxY = -Infinity;
	for ( let j = 0; j < n; ++j )
	{
		const z = ( ( ( 2 * j ) / ( n - 1 ) ) - 1 );
		for ( let i = 0; i < n; ++i )
		{
			const x = ( ( ( 2 * i ) / ( n - 1 ) ) - 1 );
			const y = height ( x, z );
			const k = ( ( j * n ) + i );

			points[ ( k * 3 )     ] = x;
			points[ ( k * 3 ) + 1 ] = y;
			points[ ( k * 3 ) + 2 ] = z;

			// The normal from the slopes, which are found numerically.
			const dx = ( ( height ( x + h, z ) - height ( x - h, z ) ) / ( 2 * h ) );
			const dz = ( ( height ( x, z + h ) - height ( x, z - h ) ) / ( 2 * h ) );
			const length = Math.sqrt ( ( dx * dx ) + 1 + ( dz * dz ) );
			normals[ ( k * 3 )     ] = ( -dx / length );
			normals[ ( k * 3 ) + 1 ] = (   1 / length );
			normals[ ( k * 3 ) + 2 ] = ( -dz / length );

			minY = Math.min ( minY, y );
			maxY = Math.max ( maxY, y );
		}
	}

	// Color the points by their height.
	for ( let k = 0; k < numPoints; ++k )
	{
		const y = points[ ( k * 3 ) + 1 ];
		const [ r, g, b ] = getMapColor ( ( y - minY ) / ( maxY - minY ) );
		colors[ ( k * 4 )     ] = r;
		colors[ ( k * 4 ) + 1 ] = g;
		colors[ ( k * 4 ) + 2 ] = b;
		colors[ ( k * 4 ) + 3 ] = 1;
	}

	// Two triangles for each square of the grid, facing up.
	const indices = new Uint32Array ( ( n - 1 ) * ( n - 1 ) * 6 );
	let m = 0;
	for ( let j = 0; j < ( n - 1 ); ++j )
	{
		for ( let i = 0; i < ( n - 1 ); ++i )
		{
			const a = ( ( j * n ) + i );
			const b = ( a + 1 );
			const c = ( a + n );
			const d = ( c + 1 );
			indices[m++] = a; indices[m++] = c; indices[m++] = b;
			indices[m++] = b; indices[m++] = c; indices[m++] = d;
		}
	}

	const geom = new Geometry ( {
		points,
		normals,
		colors,
		primitives: new Indexed ( { topology: "triangle-list", indices } ),
	} );

	// White, so the vertex colors are what's seen. Light both sides, so it
	// looks right from below too.
	const state = PhongShading.makeState();
	state.addAttribute ( new ColorAttribute ( [ 1, 1, 1, 1 ] ) );
	state.addAttribute ( new TwoSidedLight ( true ) );
	geom.state = state;

	return geom;
};


///////////////////////////////////////////////////////////////////////////////
//
//	Make a Menger sponge: a cube made of 27 smaller ones, without the center
//	one and the one in the center of each face, done again to each of the
//	smaller cubes. It's one geometry, with only the faces that can be seen,
//	each colored by where it is.
//
///////////////////////////////////////////////////////////////////////////////

export const buildSceneMengerSponge = ( level = 3 ) : Node =>
{
	// The number of cells along each side.
	const n = Math.pow ( 3, level );

	// Is the cell part of the sponge? It's not if, at any level, two or more
	// of its digits in base 3 are in the middle.
	const isFilled = ( i: number, j: number, k: number ) : boolean =>
	{
		if ( ( i < 0 ) || ( j < 0 ) || ( k < 0 ) || ( i >= n ) || ( j >= n ) || ( k >= n ) )
		{
			return false;
		}
		while ( ( i > 0 ) || ( j > 0 ) || ( k > 0 ) )
		{
			const middles = ( ( ( i % 3 ) === 1 ) ? 1 : 0 ) + ( ( ( j % 3 ) === 1 ) ? 1 : 0 ) + ( ( ( k % 3 ) === 1 ) ? 1 : 0 );
			if ( middles >= 2 )
			{
				return false;
			}
			i = Math.floor ( i / 3 );
			j = Math.floor ( j / 3 );
			k = Math.floor ( k / 3 );
		}
		return true;
	};

	const points: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];

	// The size of a cell, so that the whole sponge goes from -0.5 to 0.5.
	const size = ( 1 / n );

	// Add the square on the side of the cell that faces along the axis, in
	// the positive or negative direction. The corners go counter-clockwise
	// when seen from outside.
	const addFace = ( cell: IVector3, axis: number, positive: boolean ) : void =>
	{
		const u = ( ( axis + 1 ) % 3 );
		const v = ( ( axis + 2 ) % 3 );
		const corners = ( positive ?
			[ [ 0, 0 ], [ 1, 0 ], [ 1, 1 ], [ 0, 1 ] ] :
			[ [ 0, 0 ], [ 0, 1 ], [ 1, 1 ], [ 1, 0 ] ] );

		// The color comes from the cell's place in the sponge.
		const r = ( 0.35 + ( 0.6 * ( cell[0] / n ) ) );
		const g = ( 0.35 + ( 0.6 * ( cell[1] / n ) ) );
		const b = ( 0.35 + ( 0.6 * ( cell[2] / n ) ) );

		const first = ( points.length / 3 );
		for ( const [ cu, cv ] of corners )
		{
			const p: IVector3 = [ cell[0], cell[1], cell[2] ];
			p[axis] += ( positive ? 1 : 0 );
			p[u] += cu;
			p[v] += cv;
			points.push ( ( p[0] * size ) - 0.5, ( p[1] * size ) - 0.5, ( p[2] * size ) - 0.5 );
			colors.push ( r, g, b, 1 );
		}
		indices.push ( first, first + 1, first + 2, first, first + 2, first + 3 );
	};

	// Add the sides of each cell that aren't against another cell.
	for ( let k = 0; k < n; ++k )
	{
		for ( let j = 0; j < n; ++j )
		{
			for ( let i = 0; i < n; ++i )
			{
				if ( !isFilled ( i, j, k ) )
				{
					continue;
				}
				const cell: IVector3 = [ i, j, k ];
				for ( let axis = 0; axis < 3; ++axis )
				{
					for ( const positive of [ true, false ] )
					{
						const next: IVector3 = [ i, j, k ];
						next[axis] += ( positive ? 1 : -1 );
						if ( !isFilled ( next[0], next[1], next[2] ) )
						{
							addFace ( cell, axis, positive );
						}
					}
				}
			}
		}
	}

	const geom = new Geometry ( {
		points: new Float32Array ( points ),
		colors: new Float32Array ( colors ),
		primitives: new Indexed ( { topology: "triangle-list", indices: new Uint32Array ( indices ) } ),
	} );

	// Flat shading finds each triangle's normal itself, so there are none.
	const state = FlatShading.makeState();
	state.addAttribute ( new ColorAttribute ( [ 1, 1, 1, 1 ] ) );
	state.addAttribute ( new TwoSidedLight ( false ) );
	geom.state = state;

	return geom;
};


///////////////////////////////////////////////////////////////////////////////
//
//	All the scenes. The first one is shown when the demo starts.
//
///////////////////////////////////////////////////////////////////////////////

export const SCENES: readonly IScene[] = [
	{ name: "Menger sponge",  build: () => buildSceneMengerSponge() },
	{ name: "Ripple surface", build: buildSceneTrigSurface },
	{ name: "Simple scene",   build: buildSceneSpheres, developer: true },
];

export const getScene = ( name: string ) : ( IScene | null ) =>
{
	return ( SCENES.find ( ( scene ) => ( scene.name === name ) ) ?? null );
};
