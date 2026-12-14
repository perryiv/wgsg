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
//	The colors here are written in sRGB, like colors in CSS. Vertex colors
//	are linear, so they're converted when they go in the arrays.
//
///////////////////////////////////////////////////////////////////////////////

import { buildSceneSpheres } from "./Functions";
import {
	Arrays,
	ColorAttribute,
	ColorTool,
	FlatShading,
	Geometry,
	Indexed,
	type IVector3,
	Node,
	PhongShading,
	SolidColor,
	TwoSidedLight,
} from "../../../lib/src";


///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export interface ISampleScene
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
		const [ r, g, b ] = ColorTool.sRGBToLinear ( getMapColor ( ( y - minY ) / ( maxY - minY ) ) );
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
		const linear = ColorTool.sRGBToLinear ( [ r, g, b ] );

		const first = ( points.length / 3 );
		for ( const [ cu, cv ] of corners )
		{
			const p: IVector3 = [ cell[0], cell[1], cell[2] ];
			p[axis] += ( positive ? 1 : 0 );
			p[u] += cu;
			p[v] += cv;
			points.push ( ( p[0] * size ) - 0.5, ( p[1] * size ) - 0.5, ( p[2] * size ) - 0.5 );
			colors.push ( linear[0], linear[1], linear[2], 1 );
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
//	Small vector functions for the shapes below.
//
///////////////////////////////////////////////////////////////////////////////

const sub = ( a: IVector3, b: IVector3 ) : IVector3 => [ a[0] - b[0], a[1] - b[1], a[2] - b[2] ];
const dot = ( a: IVector3, b: IVector3 ) : number => ( ( a[0] * b[0] ) + ( a[1] * b[1] ) + ( a[2] * b[2] ) );
const cross = ( a: IVector3, b: IVector3 ) : IVector3 => [
	( a[1] * b[2] ) - ( a[2] * b[1] ),
	( a[2] * b[0] ) - ( a[0] * b[2] ),
	( a[0] * b[1] ) - ( a[1] * b[0] ),
];
const normalize = ( a: IVector3 ) : IVector3 =>
{
	const length = Math.sqrt ( dot ( a, a ) );
	return ( ( length > 0 ) ? [ a[0] / length, a[1] / length, a[2] / length ] : [ 0, 0, 0 ] );
};

// A color that cycles smoothly as the value goes from 0 to 1, and is the same
// at both ends, for shapes that are loops.
const getCycleColor = ( value: number ) : IVector3 =>
{
	const a = ( 2 * Math.PI * value );
	return [
		0.55 + ( 0.4 * Math.cos ( a ) ),
		0.55 + ( 0.4 * Math.cos ( a - ( ( 2 * Math.PI ) / 3 ) ) ),
		0.55 + ( 0.4 * Math.cos ( a + ( ( 2 * Math.PI ) / 3 ) ) ),
	];
};


///////////////////////////////////////////////////////////////////////////////
//
//	Collects the triangles of several shapes, so they become one geometry.
//
///////////////////////////////////////////////////////////////////////////////

class Mesh
{
	points: number[] = [];
	normals: number[] = [];
	colors: number[] = [];
	indices: number[] = [];

	// Add a point, and return its index.
	addPoint ( p: IVector3, n: IVector3, c: IVector3 ) : number
	{
		const linear = ColorTool.sRGBToLinear ( c );
		this.points.push ( p[0], p[1], p[2] );
		this.normals.push ( n[0], n[1], n[2] );
		this.colors.push ( linear[0], linear[1], linear[2], 1 );
		return ( ( this.points.length / 3 ) - 1 );
	}

	// Add a tube around the curve. The colors are for each point of the curve.
	// A closed curve's last point connects to its first.
	addTube ( curve: IVector3[], radius: number, sides: number, colors: IVector3[], closed: boolean ) : void
	{
		const n = curve.length;

		// The direction of the curve at each point.
		const tangents = curve.map ( ( _, i ) =>
		{
			const prev = ( closed ? curve[ ( i - 1 + n ) % n ] : curve[ Math.max ( i - 1, 0 ) ] );
			const next = ( closed ? curve[ ( i + 1 ) % n ] : curve[ Math.min ( i + 1, n - 1 ) ] );
			return normalize ( sub ( next, prev ) );
		} );

		// A direction across the curve at each point, carried along from the
		// one before so the tube doesn't twist.
		const t0 = tangents[0];
		const other: IVector3 = ( ( Math.abs ( t0[0] ) < 0.9 ) ? [ 1, 0, 0 ] : [ 0, 1, 0 ] );
		const across: IVector3[] = [ normalize ( cross ( t0, other ) ) ];
		for ( let i = 1; i < n; ++i )
		{
			const a = across[ i - 1 ];
			const t = tangents[i];
			const d = dot ( a, t );
			across.push ( normalize ( [ a[0] - ( d * t[0] ), a[1] - ( d * t[1] ), a[2] - ( d * t[2] ) ] ) );
		}

		// A loop ends up turned a little from where it started, so spread that
		// turn along it, so the last ring lines up with the first.
		let turn = 0;
		if ( closed )
		{
			const a = across[ n - 1 ];
			const d = dot ( a, t0 );
			const carried = normalize ( [ a[0] - ( d * t0[0] ), a[1] - ( d * t0[1] ), a[2] - ( d * t0[2] ) ] );
			turn = Math.atan2 ( dot ( cross ( carried, across[0] ), t0 ), dot ( carried, across[0] ) );
		}

		// Make a ring of points around each point of the curve.
		const rings: number[][] = [];
		for ( let i = 0; i < n; ++i )
		{
			const t = tangents[i];
			const u = across[i];
			const v = cross ( t, u );
			const offset = ( ( turn * i ) / n );
			const ring: number[] = [];
			for ( let j = 0; j < sides; ++j )
			{
				const a = ( ( ( 2 * Math.PI * j ) / sides ) + offset );
				const ca = Math.cos ( a );
				const sa = Math.sin ( a );
				const dir: IVector3 = [
					( ca * u[0] ) + ( sa * v[0] ),
					( ca * u[1] ) + ( sa * v[1] ),
					( ca * u[2] ) + ( sa * v[2] ),
				];
				const c = curve[i];
				ring.push ( this.addPoint (
					[ c[0] + ( radius * dir[0] ), c[1] + ( radius * dir[1] ), c[2] + ( radius * dir[2] ) ],
					dir, colors[i] ) );
			}
			rings.push ( ring );
		}

		// Connect each ring to the next, facing out.
		const numSegments = ( closed ? n : ( n - 1 ) );
		for ( let i = 0; i < numSegments; ++i )
		{
			const r0 = rings[i];
			const r1 = rings[ ( i + 1 ) % n ];
			for ( let j = 0; j < sides; ++j )
			{
				const k = ( ( j + 1 ) % sides );
				this.indices.push ( r0[j], r0[k], r1[j] );
				this.indices.push ( r0[k], r1[k], r1[j] );
			}
		}
	}

	// Make the geometry, smooth shaded and lit on both sides, colored by the
	// vertex colors.
	makeGeometry () : Geometry
	{
		const geom = new Geometry ( {
			points: new Float32Array ( this.points ),
			normals: new Float32Array ( this.normals ),
			colors: new Float32Array ( this.colors ),
			primitives: new Indexed ( { topology: "triangle-list", indices: new Uint32Array ( this.indices ) } ),
		} );
		const state = PhongShading.makeState();
		state.addAttribute ( new ColorAttribute ( [ 1, 1, 1, 1 ] ) );
		state.addAttribute ( new TwoSidedLight ( true ) );
		geom.state = state;
		return geom;
	}
}


///////////////////////////////////////////////////////////////////////////////
//
//	Make a Sierpinski pyramid: a tetrahedron made of four half-size ones at
//	its corners, done again to each of those. It's one geometry, flat shaded,
//	each face colored by where it is.
//
///////////////////////////////////////////////////////////////////////////////

export const buildSceneSierpinskiPyramid = ( level = 6 ) : Node =>
{
	const points: number[] = [];
	const colors: number[] = [];

	// A regular tetrahedron standing on its base, with its top up.
	const h = Math.sqrt ( 2 / 3 );
	const corners: IVector3[] = [
		[ 0, h * 0.75, 0 ],
		[ -0.5, -h * 0.25, -Math.sqrt ( 3 ) / 6 ],
		[ 0.5, -h * 0.25, -Math.sqrt ( 3 ) / 6 ],
		[ 0, -h * 0.25, Math.sqrt ( 3 ) / 3 ],
	];

	// Add the four faces of the tetrahedron, each going counter-clockwise
	// when seen from outside.
	const addTetrahedron = ( c: IVector3[] ) : void =>
	{
		const center: IVector3 = [
			( c[0][0] + c[1][0] + c[2][0] + c[3][0] ) / 4,
			( c[0][1] + c[1][1] + c[2][1] + c[3][1] ) / 4,
			( c[0][2] + c[1][2] + c[2][2] + c[3][2] ) / 4,
		];
		const color: IVector3 = [
			0.45 + ( 0.5 * ( center[0] + 0.5 ) ),
			0.30 + ( 0.6 * ( ( center[1] / h ) + 0.25 ) ),
			0.45 + ( 0.5 * ( center[2] + 0.3 ) ),
		];
		const linear = ColorTool.sRGBToLinear ( color );
		for ( const [ a, b, d, opposite ] of [ [ 0, 1, 2, 3 ], [ 0, 2, 3, 1 ], [ 0, 3, 1, 2 ], [ 1, 3, 2, 0 ] ] )
		{
			let face = [ c[a], c[b], c[d] ];
			const normal = cross ( sub ( face[1], face[0] ), sub ( face[2], face[0] ) );
			if ( dot ( normal, sub ( face[0], c[opposite] ) ) < 0 )
			{
				face = [ face[0], face[2], face[1] ];
			}
			for ( const p of face )
			{
				points.push ( p[0], p[1], p[2] );
				colors.push ( linear[0], linear[1], linear[2], 1 );
			}
		}
	};

	// Split the tetrahedron into four at its corners, until we're at the
	// smallest ones.
	const split = ( c: IVector3[], depth: number ) : void =>
	{
		if ( depth <= 0 )
		{
			addTetrahedron ( c );
			return;
		}
		const mid = ( a: IVector3, b: IVector3 ) : IVector3 => [ ( a[0] + b[0] ) / 2, ( a[1] + b[1] ) / 2, ( a[2] + b[2] ) / 2 ];
		for ( let i = 0; i < 4; ++i )
		{
			split ( c.map ( ( p ) => mid ( c[i], p ) ), ( depth - 1 ) );
		}
	};
	split ( corners, level );

	const geom = new Geometry ( {
		points: new Float32Array ( points ),
		colors: new Float32Array ( colors ),
		primitives: new Arrays ( { topology: "triangle-list", count: ( points.length / 3 ) } ),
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
//	Make a DNA double helix: two backbones twisting around each other, joined
//	by rungs that are the base pairs, each half colored by its base.
//
///////////////////////////////////////////////////////////////////////////////

export const buildSceneDnaHelix = () : Node =>
{
	const mesh = new Mesh();

	const turns = 3;
	const height = 3.4;          // Along the up axis.
	const radius = 1.0;          // Of the helix.
	const groove = ( 0.75 * Math.PI ); // How far around the second backbone is.
	const rungsPerTurn = 10;

	// A point on a backbone.
	const backbone = ( t: number, start: number ) : IVector3 =>
	{
		const a = ( start + ( 2 * Math.PI * turns * t ) );
		return [ radius * Math.cos ( a ), ( height * t ) - ( height / 2 ), radius * Math.sin ( a ) ];
	};

	// The two backbones.
	const numPoints = 300;
	for ( const [ start, color ] of [ [ 0, [ 0.85, 0.85, 0.80 ] ], [ groove, [ 0.65, 0.70, 0.85 ] ] ] as [ number, IVector3 ][] )
	{
		const curve: IVector3[] = [];
		for ( let i = 0; i <= numPoints; ++i )
		{
			curve.push ( backbone ( i / numPoints, start ) );
		}
		mesh.addTube ( curve, 0.12, 16, curve.map ( () => color ), false );
	}

	// The rungs, each made of two bases that meet in the middle.
	const bases: [ IVector3, IVector3 ][] = [
		[ [ 0.85, 0.25, 0.25 ], [ 0.25, 0.45, 0.85 ] ], // A and T.
		[ [ 0.25, 0.70, 0.30 ], [ 0.95, 0.80, 0.20 ] ], // G and C.
	];
	const numRungs = ( turns * rungsPerTurn );
	for ( let i = 0; i < numRungs; ++i )
	{
		const t = ( ( i + 0.5 ) / numRungs );
		const a = backbone ( t, 0 );
		const b = backbone ( t, groove );
		const m: IVector3 = [ ( a[0] + b[0] ) / 2, ( a[1] + b[1] ) / 2, ( a[2] + b[2] ) / 2 ];
		const pair = bases[ i % 2 ];
		const [ first, second ] = ( ( ( i * 7 ) % 3 ) === 0 ) ? [ pair[1], pair[0] ] : pair;
		mesh.addTube ( [ a, m ], 0.05, 10, [ first, first ], false );
		mesh.addTube ( [ m, b ], 0.05, 10, [ second, second ], false );
	}

	return mesh.makeGeometry();
};


///////////////////////////////////////////////////////////////////////////////
//
//	Make a torus knot: a tube that winds around a donut p times one way and
//	q times the other before it meets itself.
//
///////////////////////////////////////////////////////////////////////////////

export const buildSceneTorusKnot = ( p = 3, q = 7 ) : Node =>
{
	const mesh = new Mesh();

	const numPoints = 1200;
	const curve: IVector3[] = [];
	const colors: IVector3[] = [];
	for ( let i = 0; i < numPoints; ++i )
	{
		const t = ( i / numPoints );
		const a = ( 2 * Math.PI * t );
		const r = ( 2 + Math.cos ( q * a ) );
		// Lying flat, with the up axis through the hole.
		curve.push ( [ r * Math.cos ( p * a ), Math.sin ( q * a ), r * Math.sin ( p * a ) ] );
		colors.push ( getCycleColor ( t ) );
	}
	mesh.addTube ( curve, 0.25, 20, colors, true );

	return mesh.makeGeometry();
};


///////////////////////////////////////////////////////////////////////////////
//
//	Make the Lorenz attractor: the path of a point moved by a simple system of
//	equations for air rising in heat, which loops around two centers without
//	ever repeating. It's one long line, colored from start to end.
//
///////////////////////////////////////////////////////////////////////////////

export const buildSceneLorenzAttractor = () : Node =>
{
	const sigma = 10;
	const rho = 28;
	const beta = ( 8 / 3 );
	const dt = 0.004;
	const numPoints = 20000;

	const points = new Float32Array ( numPoints * 3 );
	const colors = new Float32Array ( numPoints * 4 );

	let x = 0.1;
	let y = 0;
	let z = 0;
	for ( let i = 0; i < numPoints; ++i )
	{
		// One step of the equations, with the midpoint method.
		const fx = ( ax: number, ay: number ) : number => ( sigma * ( ay - ax ) );
		const fy = ( ax: number, ay: number, az: number ) : number => ( ( ax * ( rho - az ) ) - ay );
		const fz = ( ax: number, ay: number, az: number ) : number => ( ( ax * ay ) - ( beta * az ) );
		const mx = ( x + ( 0.5 * dt * fx ( x, y ) ) );
		const my = ( y + ( 0.5 * dt * fy ( x, y, z ) ) );
		const mz = ( z + ( 0.5 * dt * fz ( x, y, z ) ) );
		x += ( dt * fx ( mx, my ) );
		y += ( dt * fy ( mx, my, mz ) );
		z += ( dt * fz ( mx, my, mz ) );

		// Its z is up, which is our y. Scale it down, around its middle.
		points[ ( i * 3 )     ] = ( x / 20 );
		points[ ( i * 3 ) + 1 ] = ( ( z - 25 ) / 20 );
		points[ ( i * 3 ) + 2 ] = ( y / 20 );

		const [ r, g, b ] = ColorTool.sRGBToLinear ( getMapColor ( i / ( numPoints - 1 ) ) );
		colors[ ( i * 4 )     ] = r;
		colors[ ( i * 4 ) + 1 ] = g;
		colors[ ( i * 4 ) + 2 ] = b;
		colors[ ( i * 4 ) + 3 ] = 1;
	}

	const geom = new Geometry ( {
		points,
		colors,
		primitives: new Arrays ( { topology: "line-strip", count: numPoints } ),
	} );

	const state = SolidColor.makeState();
	state.addAttribute ( new ColorAttribute ( [ 1, 1, 1, 1 ] ) );
	geom.state = state;

	return geom;
};


///////////////////////////////////////////////////////////////////////////////
//
//	All the sample scenes. The first one is shown when the demo starts.
//
///////////////////////////////////////////////////////////////////////////////

export const SAMPLE_SCENES: readonly ISampleScene[] = [
	{ name: "Menger sponge",      build: buildSceneMengerSponge },
	{ name: "Sierpinski pyramid", build: buildSceneSierpinskiPyramid },
	{ name: "Ripple surface",     build: buildSceneTrigSurface },
	{ name: "DNA helix",          build: buildSceneDnaHelix },
	{ name: "Torus knot",         build: buildSceneTorusKnot },
	{ name: "Lorenz attractor",   build: buildSceneLorenzAttractor },
	{ name: "Simple scene",       build: buildSceneSpheres, developer: true },
];

export const getSampleScene = ( name: string ) : ( ISampleScene | null ) =>
{
	return ( SAMPLE_SCENES.find ( ( scene ) => ( scene.name === name ) ) ?? null );
};
