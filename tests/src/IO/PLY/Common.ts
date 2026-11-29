///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test code for the parts of reading a PLY file that do not depend on its
//	format.
//
///////////////////////////////////////////////////////////////////////////////

import { expect } from "chai";
import { DEVELOPER_BUILD } from "../../../../lib/src/Tools/Environment";
import { FlatShading } from "../../../../lib/src/Shaders/FlatShading";
import { PhongShading } from "../../../../lib/src/Shaders/PhongShading";
import { SolidColor } from "../../../../lib/src/Shaders/SolidColor";
import { Color } from "../../../../lib/src/Math/Color";
import { TRANSPARENT_BIN } from "../../../../lib/src/Tools/Constants";
import { Arrays, ColorAttribute, CullFace, Depth, Geometry, Group, Indexed, State } from "../../../../lib/src/Scene";
import type { Node as SceneNode } from "../../../../lib/src/Scene";
import {
	getColorTypes,
	getLayout,
	MeshBuilder,
	PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY,
	PLY_MAX_VERTICES_FOR_16_BIT_INDICES,
} from "../../../../lib/src/IO/Readers/PLY/Common";
import { parseHeader, type IPlyHeader } from "../../../../lib/src/IO/Readers/PLY/Header";


///////////////////////////////////////////////////////////////////////////////
//
//	Helper functions.
//
///////////////////////////////////////////////////////////////////////////////

/**
 * Parse a header with the given lines between the format and "end_header".
 * @param {string[]} lines The lines.
 * @returns {IPlyHeader} The header.
 */
const makeHeader = ( lines: string[] ) : IPlyHeader =>
{
	const text = [ "ply", "format ascii 1.0", ...lines, "end_header", "" ].join ( "\n" );
	return parseHeader ( new TextEncoder().encode ( text ) )!;
};

// The usual faces.
const FACES = [ "element face 1", "property list uchar int vertex_indices" ];

/**
 * Get the message of the error thrown when getting the layout.
 * @param {string[]} lines The lines of the header.
 * @returns {string} The error message.
 */
const getLayoutError = ( lines: string[] ) : string =>
{
	const header = makeHeader ( lines );
	try
	{
		getLayout ( header );
	}
	catch ( error )
	{
		return ( error as Error ).message;
	}
	throw new Error ( "Getting the layout did not throw" );
};

/**
 * Make a builder for the points, which are given as [ x0, y0, z0, ... ].
 * @param {number[]} points The points.
 * @param {object} [options] The options.
 * @param {number[]} [options.normals] The normals.
 * @param {number} [options.maxVertices] The most vertices in one geometry.
 * @returns {MeshBuilder} The builder.
 */
const makeBuilder = ( points: number[], options?: { normals?: number[], maxVertices?: number } ) : MeshBuilder =>
{
	const { normals, maxVertices } = ( options ?? {} );
	const builder = new MeshBuilder ( {
		numVertices: points.length / 3,
		hasNormals: !!normals,
		color: [ 0.1, 0.2, 0.3, 1 ],
		maxVertices,
	} );
	builder.points.set ( points );
	if ( normals )
	{
		builder.normals!.set ( normals );
	}
	return builder;
};

/**
 * Get the geometries in the group.
 * @param {Group} group The group.
 * @returns {Geometry[]} The geometries.
 */
const getGeometries = ( group: Group ) : Geometry[] =>
{
	const answer: Geometry[] = [];
	group.forEachChild ( ( child ) =>
	{
		expect ( child ).to.be.instanceOf ( Geometry );
		answer.push ( child as Geometry );
	} );
	return answer;
};

/**
 * Get the arrays of the geometry as plain arrays.
 * @param {Geometry} geom The geometry.
 * @returns {{ points: number[], normals: number[] | null, indices: number[] }} The arrays.
 */
const getArrays = ( geom: Geometry ) : { points: number[], normals: ( number[] | null ), indices: number[] } =>
{
	const prims = geom.primitives;
	expect ( prims?.length ).to.equal ( 1 );
	expect ( prims![0] ).to.be.instanceOf ( Indexed );
	const indexed = prims![0] as Indexed;
	expect ( indexed.topology ).to.equal ( "triangle-list" );
	const normals = geom.normals?.values;
	return {
		points: Array.from ( geom.points!.values! ),
		normals: ( normals ? Array.from ( normals ) : null ),
		indices: Array.from ( indexed.indices!.values! ),
	};
};

/**
 * Get the message of the error thrown by the function.
 * @param {Function} fun The function.
 * @returns {string} The error message.
 */
const getError = ( fun: () => void ) : string =>
{
	try
	{
		fun();
	}
	catch ( error )
	{
		return ( error as Error ).message;
	}
	throw new Error ( "The function did not throw" );
};

/**
 * Add triangles that use vertices 0 to count - 1, in a strip.
 * @param {MeshBuilder} builder The builder.
 * @param {number} count How many vertices to use, at least 3.
 */
const addTrianglesThrough = ( builder: MeshBuilder, count: number ) : void =>
{
	for ( let i = 2; i < count; ++i )
	{
		builder.addTriangle ( i - 2, i - 1, i );
	}
};

/**
 * Add lines that use vertices 0 to count - 1, one after the other.
 * @param {MeshBuilder} builder The builder.
 * @param {number} count How many vertices to use, at least 2.
 */
const addLinesThrough = ( builder: MeshBuilder, count: number ) : void =>
{
	for ( let i = 1; i < count; ++i )
	{
		builder.addEdge ( i - 1, i );
	}
};

/**
 * Get each geometry in the scene with the state it's drawn with, its own or
 * else the nearest one above it. A geometry under more than one group is
 * listed once for each.
 * @param {SceneNode} node The scene.
 * @param {State | null} [above] The state above it.
 * @returns {{ geom: Geometry, state: State | null }[]} The geometries and states.
 */
const getDrawn = ( node: SceneNode, above: ( State | null ) = null ) : { geom: Geometry, state: ( State | null ) }[] =>
{
	const state = ( node.state ?? above );
	if ( node instanceof Geometry )
	{
		return [ { geom: node, state } ];
	}
	const answer: { geom: Geometry, state: ( State | null ) }[] = [];
	if ( node instanceof Group )
	{
		node.forEachChild ( ( child ) => { answer.push ( ...getDrawn ( child, state ) ); } );
	}
	return answer;
};

/**
 * Is the state for see-through shapes: in the transparent bin, sorted back
 * to front, without writing depth?
 * @param {State | null} state The state.
 * @returns {boolean} Whether it is.
 */
const isSeeThrough = ( state: ( State | null ) ) : boolean =>
{
	const depth = state?.getAttribute ( Depth.getClassName() ) as ( Depth | null | undefined );
	return ( ( TRANSPARENT_BIN === state?.bin ) && ( "back-to-front" === state.binSort ) && ( false === depth?.write ) );
};

/**
 * Get the cull mode of the state, or null if it has none.
 * @param {State | null} state The state.
 * @returns {string | null} The cull mode.
 */
const getCullMode = ( state: ( State | null ) ) : ( string | null ) =>
{
	return ( ( state?.getAttribute ( CullFace.getClassName() ) as ( CullFace | null | undefined ) )?.mode ?? null );
};

// Six points that make a strip of four triangles:
//
//	3---4---5
//	| \ | \ |
//	0---1---2
//
const STRIP = [
	0, 0, 0,  1, 0, 0,  2, 0, 0,
	0, 1, 0,  1, 1, 0,  2, 1, 0,
];
const STRIP_FACES = [ [ 0, 1, 3 ], [ 1, 4, 3 ], [ 1, 2, 4 ], [ 2, 5, 4 ] ];

/**
 * Make a builder for the strip with 8-bit vertex colors, and no color of its
 * own. Vertex i is ( 10 * i, 20 * i, 30 * i ).
 * @param {number} [maxVertices] The most vertices in one geometry.
 * @returns {MeshBuilder} The builder.
 */
const makeColorBuilder = ( maxVertices?: number ) : MeshBuilder =>
{
	const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8" ], maxVertices } );
	builder.points.set ( STRIP );
	for ( let i = 0; i < 6; ++i )
	{
		builder.setColor ( i, 10 * i, 20 * i, 30 * i );
	}
	return builder;
};

/**
 * Get the linear color of vertex i of the color builder.
 * @param {number} i The vertex.
 * @returns {number[]} The color.
 */
const getStripColor = ( i: number ) : number[] =>
{
	return [ ...Color.sRGBToLinear ( [ 10 * i / 255, 20 * i / 255, 30 * i / 255 ] ), 1 ];
};

/**
 * Expect the numbers to be close to the expected ones.
 * @param {ArrayLike<number> | null | undefined} actual The numbers.
 * @param {number[]} expected The expected numbers.
 */
const expectClose = ( actual: ( ArrayLike<number> | null | undefined ), expected: number[] ) : void =>
{
	expect ( actual ).to.not.be.null;
	expect ( actual ).to.not.be.undefined;
	expect ( actual!.length ).to.equal ( expected.length );
	expected.forEach ( ( value, i ) => expect ( actual![i] ).to.be.closeTo ( value, 1e-6 ) );
};

/**
 * Get the color of the state's ColorAttribute.
 * @param {Geometry} geom The geometry.
 * @returns {number[]} The color.
 */
const getStateColor = ( geom: Geometry ) : number[] =>
{
	const color = Array.from ( geom.state!.attributes.values() ).find (
		( attr ) : attr is ColorAttribute => ( attr instanceof ColorAttribute ) );
	return Array.from ( color!.color );
};


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Common", function ()
	{
		describe ( "Layout", function ()
		{
			it ( "Should find the points and faces", function ()
			{
				const header = makeHeader ( [ "element vertex 3", "property float x", "property float y", "property float z", ...FACES ] );
				const layout = getLayout ( header );
				expect ( layout.vertex ).to.equal ( header.elements[0] );
				expect ( layout.face ).to.equal ( header.elements[1] );
				expect ( [ layout.x, layout.y, layout.z ] ).to.deep.equal ( [ 0, 1, 2 ] );
				expect ( layout.normal ).to.be.null;
				expect ( layout.faceIndices ).to.equal ( 0 );
			} );

			it ( "Should find the properties wherever they are", function ()
			{
				const header = makeHeader ( [
					"element vertex 3",
					"property float confidence",
					"property float z",
					"property float nz",
					"property float x",
					"property float ny",
					"property float y",
					"property float nx",
					"element edge 0",
					"property uchar red",
					"property int vertex2",
					"property int vertex1",
					"element face 1",
					"property uchar flags",
					"property list uchar uint vertex_index",
				] );
				const layout = getLayout ( header );
				expect ( [ layout.x, layout.y, layout.z ] ).to.deep.equal ( [ 3, 5, 1 ] );
				expect ( layout.normal ).to.deep.equal ( [ 6, 4, 2 ] );
				expect ( layout.faceIndices ).to.equal ( 1 );
				expect ( layout.edgeVertices ).to.deep.equal ( [ 2, 1 ] );
			} );

			it ( "Should find the edges, and need neither faces nor edges", function ()
			{
				const xyz = [ "element vertex 3", "property float x", "property float y", "property float z" ];
				const edges = makeHeader ( [ ...xyz, "element edge 1", "property int vertex1", "property int vertex2" ] );
				const layout = getLayout ( edges );
				expect ( layout.edge ).to.equal ( edges.elements[1] );
				expect ( layout.edgeVertices ).to.deep.equal ( [ 0, 1 ] );
				expect ( layout.face ).to.be.null;
				expect ( layout.faceIndices ).to.equal ( -1 );

				// A point cloud.
				const points = getLayout ( makeHeader ( xyz ) );
				expect ( points.face ).to.be.null;
				expect ( points.edge ).to.be.null;
				expect ( points.edgeVertices ).to.be.null;
			} );

			it ( "Should find the colors with either names, only when all three are there", function ()
			{
				const xyz = [ "element vertex 3", "property float x", "property float y", "property float z" ];
				const rgb = makeHeader ( [ ...xyz, "property uchar blue", "property uchar alpha", "property uchar red", "property ushort green" ] );
				const layout = getLayout ( rgb );
				expect ( layout.color ).to.deep.equal ( [ 5, 6, 3, 4 ] ); // With the alpha.
				expect ( getColorTypes ( layout ) ).to.deep.equal ( [ "uint8", "uint16", "uint8", "uint8" ] );

				const diffuse = getLayout ( makeHeader ( [ ...xyz, "property float diffuse_red", "property float diffuse_green", "property float diffuse_blue" ] ) );
				expect ( diffuse.color ).to.deep.equal ( [ 3, 4, 5 ] );
				expect ( getColorTypes ( diffuse ) ).to.deep.equal ( [ "float32", "float32", "float32" ] );

				// Not all three, or mixed names.
				for ( const colors of [
					[],
					[ "property uchar red", "property uchar green" ],
					[ "property uchar red", "property uchar green", "property uchar diffuse_blue" ],
				] )
				{
					const none = getLayout ( makeHeader ( [ ...xyz, ...colors ] ) );
					expect ( none.color ).to.be.null;
					expect ( getColorTypes ( none ) ).to.be.null;
				}

				expect ( getLayoutError ( [ ...xyz, "property list uchar uchar red" ] ) ).to.equal (
					"PLY property 'red' of element 'vertex' should be a number, not a list" );
			} );

			it ( "Should find the alpha with the colors, with either names", function ()
			{
				const xyz = [ "element vertex 3", "property float x", "property float y", "property float z" ];
				const rgb = [ "property uchar red", "property uchar green", "property uchar blue" ];
				const diffuse = [ "property float diffuse_red", "property float diffuse_green", "property float diffuse_blue" ];
				expect ( getLayout ( makeHeader ( [ ...xyz, ...rgb, "property uchar alpha" ] ) ).color ).to.deep.equal ( [ 3, 4, 5, 6 ] );
				expect ( getLayout ( makeHeader ( [ ...xyz, "property float diffuse_alpha", ...diffuse ] ) ).color ).to.deep.equal ( [ 4, 5, 6, 3 ] );
				expect ( getLayout ( makeHeader ( [ ...xyz, ...diffuse, "property ushort alpha" ] ) ).color ).to.deep.equal ( [ 3, 4, 5, 6 ] );
				expect ( getColorTypes ( getLayout ( makeHeader ( [ ...xyz, ...diffuse, "property ushort alpha" ] ) ) ) ).to.deep.equal (
					[ "float32", "float32", "float32", "uint16" ] );

				// Without all three colors, or with the other set's alpha.
				expect ( getLayout ( makeHeader ( [ ...xyz, "property uchar alpha" ] ) ).color ).to.be.null;
				expect ( getLayout ( makeHeader ( [ ...xyz, ...rgb, "property uchar diffuse_alpha" ] ) ).color ).to.deep.equal ( [ 3, 4, 5 ] );

				// The faces and edges.
				const layout = getLayout ( makeHeader ( [ ...xyz,
					"element face 1", "property list uchar int vertex_indices", ...rgb, "property uchar alpha",
					"element edge 1", "property int vertex1", "property int vertex2", "property float alpha", ...diffuse ] ) );
				expect ( layout.faceColor ).to.deep.equal ( [ 1, 2, 3, 4 ] );
				expect ( getColorTypes ( layout, "face" ) ).to.deep.equal ( [ "uint8", "uint8", "uint8", "uint8" ] );
				expect ( layout.edgeColor ).to.deep.equal ( [ 3, 4, 5, 2 ] );
				expect ( getColorTypes ( layout, "edge" ) ).to.deep.equal ( [ "float32", "float32", "float32", "float32" ] );

				expect ( getLayoutError ( [ ...xyz, ...rgb, "property list uchar uchar alpha" ] ) ).to.equal (
					"PLY property 'alpha' of element 'vertex' should be a number, not a list" );
			} );

			it ( "Should find the colors of the faces and edges, with either names, only when all three are there", function ()
			{
				const xyz = [ "element vertex 3", "property float x", "property float y", "property float z" ];
				const header = makeHeader ( [ ...xyz,
					"element face 1", "property uchar green", "property list uchar int vertex_indices", "property uchar red", "property ushort blue",
					"element edge 1", "property int vertex1", "property float diffuse_blue", "property int vertex2",
					"property float diffuse_red", "property double diffuse_green" ] );
				const layout = getLayout ( header );
				expect ( layout.color ).to.be.null;
				expect ( layout.faceColor ).to.deep.equal ( [ 2, 0, 3 ] );
				expect ( getColorTypes ( layout, "face" ) ).to.deep.equal ( [ "uint8", "uint8", "uint16" ] );
				expect ( layout.edgeColor ).to.deep.equal ( [ 3, 4, 1 ] );
				expect ( getColorTypes ( layout, "edge" ) ).to.deep.equal ( [ "float32", "float64", "float32" ] );
				expect ( getColorTypes ( layout ) ).to.be.null;
				expect ( getColorTypes ( layout, "vertex" ) ).to.be.null;

				// Not all three, or mixed names, or no faces or edges.
				const partial = getLayout ( makeHeader ( [ ...xyz,
					"element face 1", "property list uchar int vertex_indices", "property uchar red", "property uchar green",
					"element edge 1", "property int vertex1", "property int vertex2", "property uchar red", "property uchar green",
					"property uchar diffuse_blue" ] ) );
				const none = getLayout ( makeHeader ( xyz ) );
				for ( const layout of [ partial, none ] )
				{
					expect ( layout.faceColor ).to.be.null;
					expect ( layout.edgeColor ).to.be.null;
					expect ( getColorTypes ( layout, "face" ) ).to.be.null;
					expect ( getColorTypes ( layout, "edge" ) ).to.be.null;
				}

				// A color that is a list.
				expect ( getLayoutError ( [ ...xyz, ...FACES, "property list uchar uchar red" ] ) ).to.equal (
					"PLY property 'red' of element 'face' should be a number, not a list" );
				expect ( getLayoutError ( [ ...xyz, "element edge 1", "property int vertex1", "property int vertex2",
					"property list uchar uchar blue" ] ) ).to.equal ( "PLY property 'blue' of element 'edge' should be a number, not a list" );
			} );

			it ( "Should not use the normals unless all three are there", function ()
			{
				const header = makeHeader ( [ "element vertex 3", "property float x", "property float y", "property float z",
					"property float nx", "property float ny", ...FACES ] );
				expect ( getLayout ( header ).normal ).to.be.null;
			} );

			it ( "Should reject a file without what it needs", function ()
			{
				const xyz = [ "property float x", "property float y", "property float z" ];
				expect ( getLayoutError ( FACES ) ).to.equal ( "The PLY file has no 'vertex' element" );
				expect ( getLayoutError ( [ "element vertex 1", "property float x", "property float z", ...FACES ] ) ).to.equal (
					"The PLY vertices have no 'y' property" );
				expect ( getLayoutError ( [ "element vertex 1", "property list uchar float x", "property float y", "property float z", ...FACES ] ) ).to.equal (
					"PLY property 'x' of element 'vertex' should be a number, not a list" );
				expect ( getLayoutError ( [ "element vertex 1", ...xyz, "property list uchar float nx", ...FACES ] ) ).to.equal (
					"PLY property 'nx' of element 'vertex' should be a number, not a list" );
				expect ( getLayoutError ( [ ...FACES, "element vertex 1", ...xyz ] ) ).to.equal (
					"The PLY faces come before the vertices, which is not supported" );
				expect ( getLayoutError ( [ "element vertex 1", ...xyz, "element face 1", "property list uchar int corners" ] ) ).to.equal (
					"The PLY faces have no 'vertex_indices' property" );
				expect ( getLayoutError ( [ "element vertex 1", ...xyz, "element face 1", "property int vertex_indices" ] ) ).to.equal (
					"PLY property 'vertex_indices' of element 'face' should be a list" );
				expect ( getLayoutError ( [ "element vertex 1", ...xyz, "element face 1", "property list uchar float vertex_indices" ] ) ).to.equal (
					"PLY property 'vertex_indices' of element 'face' should be a list of integers" );
			} );

			it ( "Should reject edges without what they need", function ()
			{
				const vertices = [ "element vertex 1", "property float x", "property float y", "property float z" ];
				const edge = ( ...properties: string[] ) => [ "element edge 1", ...properties ];
				expect ( getLayoutError ( [ ...edge ( "property int vertex1", "property int vertex2" ), ...vertices ] ) ).to.equal (
					"The PLY edges come before the vertices, which is not supported" );
				expect ( getLayoutError ( [ ...vertices, ...edge ( "property int vertex2" ) ] ) ).to.equal (
					"The PLY edges have no 'vertex1' property" );
				expect ( getLayoutError ( [ ...vertices, ...edge ( "property int vertex1" ) ] ) ).to.equal (
					"The PLY edges have no 'vertex2' property" );
				expect ( getLayoutError ( [ ...vertices, ...edge ( "property list uchar int vertex1", "property int vertex2" ) ] ) ).to.equal (
					"PLY property 'vertex1' of element 'edge' should be a number, not a list" );
				expect ( getLayoutError ( [ ...vertices, ...edge ( "property int vertex1", "property float vertex2" ) ] ) ).to.equal (
					"PLY property 'vertex2' of element 'edge' should be an integer" );
				expect ( getLayoutError ( [ ...vertices, ...edge ( "property double vertex1", "property int vertex2" ) ] ) ).to.equal (
					"PLY property 'vertex1' of element 'edge' should be an integer" );
			} );
		} );

		describe ( "Builder", function ()
		{
			it ( "Should make one geometry for a few triangles", function ()
			{
				const builder = makeBuilder ( STRIP );
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 1 );

				// The vertices are in the order they are first used.
				const { points, normals, indices } = getArrays ( geometries[0] );
				expect ( points ).to.deep.equal ( [ 0, 0, 0,  1, 0, 0,  0, 1, 0,  1, 1, 0,  2, 0, 0,  2, 1, 0 ] );
				expect ( indices ).to.deep.equal ( [ 0, 1, 2,  1, 3, 2,  1, 4, 3,  4, 5, 3 ] );
				expect ( normals ).to.be.null;
			} );

			it ( "Should use 16-bit indices when the file has few vertices, and the size that is used", function ()
			{
				const builder = makeBuilder ( STRIP );
				builder.addFace ( [ 0, 1, 3 ] );
				const geom = getGeometries ( builder.finish() )[0];
				const indices = ( geom.primitives![0] as Indexed ).indices!.values!;
				expect ( indices ).to.be.instanceOf ( Uint16Array );
				expect ( indices.length ).to.equal ( 3 );
				expect ( geom.points!.values!.length ).to.equal ( 9 );
			} );

			it ( "Should use 16-bit indices when the vertices used fit, even when a geometry has room for more", function ()
			{
				const numVertices = PLY_MAX_VERTICES_FOR_16_BIT_INDICES + 10;
				const builder = new MeshBuilder ( { numVertices, hasNormals: false, maxVertices: numVertices } );
				builder.addTriangle ( 0, 1, numVertices - 1 );
				builder.addEdge ( 2, numVertices - 1 );
				for ( const geom of getGeometries ( builder.finish() ) )
				{
					expect ( ( geom.primitives![0] as Indexed ).indices!.values ).to.be.instanceOf ( Uint16Array );
				}

				// The same with face colors, which give a geometry room for copies.
				const colored = new MeshBuilder ( { numVertices: 20000, hasNormals: false, faceColorTypes: [ "uint8", "uint8", "uint8" ] } );
				colored.addFace ( [ 0, 1, 2 ], 3, [ 255, 0, 0 ] );
				const [ geom ] = getGeometries ( colored.finish() );
				expect ( ( geom.primitives![0] as Indexed ).indices!.values ).to.be.instanceOf ( Uint16Array );
			} );

			it ( "Should use 32-bit indices only when a geometry uses more than 65536 vertices", function ()
			{
				const numVertices = PLY_MAX_VERTICES_FOR_16_BIT_INDICES + 1;
				for ( const used of [ PLY_MAX_VERTICES_FOR_16_BIT_INDICES, numVertices ] )
				{
					const triangles = new MeshBuilder ( { numVertices, hasNormals: false, maxVertices: numVertices } );
					addTrianglesThrough ( triangles, used );
					const lines = new MeshBuilder ( { numVertices, hasNormals: false, maxVertices: numVertices } );
					addLinesThrough ( lines, used );
					for ( const builder of [ triangles, lines ] )
					{
						const geometries = getGeometries ( builder.finish() );
						expect ( geometries.length ).to.equal ( 1 );
						const indices = ( geometries[0].primitives![0] as Indexed ).indices!.values!;
						expect ( geometries[0].points!.values!.length ).to.equal ( used * 3 );
						expect ( indices ).to.be.instanceOf ( ( used > PLY_MAX_VERTICES_FOR_16_BIT_INDICES ) ? Uint32Array : Uint16Array );

						// The last index is the last vertex, which 16 bits can hold.
						expect ( indices[indices.length - 1] ).to.equal ( used - 1 );
					}
				}
			} );

			it ( "Should use flat shading without normals, and smooth shading with them", function ()
			{
				const flat = makeBuilder ( STRIP );
				flat.addFace ( [ 0, 1, 3 ] );
				expect ( getGeometries ( flat.finish() )[0].state?.shader ).to.be.instanceOf ( FlatShading );

				const normals = STRIP.map ( ( _, i ) => ( i % 3 ) ); // Not real normals, but easy to check.
				const smooth = makeBuilder ( STRIP, { normals } );
				smooth.addFace ( [ 5, 2, 4 ] );
				const geom = getGeometries ( smooth.finish() )[0];
				expect ( geom.state?.shader ).to.be.instanceOf ( PhongShading );
				expect ( getArrays ( geom ).normals ).to.deep.equal ( [ 0, 1, 2,  0, 1, 2,  0, 1, 2 ] );
			} );

			it ( "Should copy the points and normals that each geometry uses", function ()
			{
				const normals = [ ...Array ( 18 ).keys() ].map ( ( i ) => ( i * 10 ) );
				const builder = makeBuilder ( STRIP, { normals } );
				builder.addFace ( [ 5, 2, 4 ] );
				const { points, normals: n } = getArrays ( getGeometries ( builder.finish() )[0] );
				expect ( points ).to.deep.equal ( [ 2, 1, 0,  2, 0, 0,  1, 1, 0 ] );
				expect ( n ).to.deep.equal ( [ 150, 160, 170,  60, 70, 80,  120, 130, 140 ] );
			} );

			it ( "Should split faces with more than three vertices into triangles", function ()
			{
				const builder = makeBuilder ( STRIP );
				builder.addFace ( [ 0, 1, 2, 5, 4, 3 ] );
				const { indices } = getArrays ( getGeometries ( builder.finish() )[0] );
				expect ( indices ).to.deep.equal ( [ 0, 1, 2,  0, 2, 3,  0, 3, 4,  0, 4, 5 ] );
			} );

			it ( "Should use only the given count of indices", function ()
			{
				const builder = makeBuilder ( STRIP );
				builder.addFace ( new Uint32Array ( [ 0, 1, 3, 4, 99, 99 ] ), 4 );
				const { indices } = getArrays ( getGeometries ( builder.finish() )[0] );
				expect ( indices ).to.deep.equal ( [ 0, 1, 2,  0, 2, 3 ] );
			} );

			it ( "Should ignore faces with fewer than three vertices", function ()
			{
				const builder = makeBuilder ( STRIP );
				builder.addFace ( [] );
				builder.addFace ( [ 0 ] );
				builder.addFace ( [ 0, 1 ] );
				builder.addFace ( [ 0, 1, 3 ], 2 );
				expect ( getGeometries ( builder.finish() ) ).to.deep.equal ( [] );
			} );

			it ( "Should make an empty group when there are no vertices", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 0, hasNormals: false } );
				const scene = builder.finish();
				expect ( scene ).to.be.instanceOf ( Group );
				expect ( getGeometries ( scene ) ).to.deep.equal ( [] );
			} );

			it ( "Should draw all the vertices as points when there are no faces or edges", function ()
			{
				const builder = makeBuilder ( STRIP );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 1 );
				const [ geom ] = geometries;
				const prims = geom.primitives![0];
				expect ( prims ).to.be.instanceOf ( Arrays );
				expect ( prims.topology ).to.equal ( "point-list" );
				expect ( ( prims as Arrays ).first ).to.equal ( 0 );
				expect ( ( prims as Arrays ).count ).to.equal ( 6 );
				expect ( geom.state!.shader ).to.equal ( SolidColor.instance );

				// They fit in one geometry, so it uses the array of all the points,
				// without a copy.
				expect ( geom.points!.values ).to.equal ( builder.points );
			} );

			it ( "Should split the points into geometries with at most the most vertices", function ()
			{
				const builder = makeBuilder ( STRIP, { normals: STRIP, maxVertices: 4 } );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.map ( ( g ) => ( g.primitives![0] as Arrays ).count ) ).to.deep.equal ( [ 4, 2 ] );
				expect ( geometries.flatMap ( ( g ) => Array.from ( g.points!.values! ) ) ).to.deep.equal ( STRIP );

				// The points are drawn without lighting, so they don't need normals.
				geometries.forEach ( ( g ) => expect ( g.normals ).to.be.null );
				expect ( geometries[0].state ).to.equal ( geometries[1].state );
			} );

			it ( "Should not draw the points when there are faces or edges, even ones that can't be drawn", function ()
			{
				const faces = makeBuilder ( STRIP );
				faces.addFace ( [ 0, 1 ] );
				expect ( getGeometries ( faces.finish() ) ).to.deep.equal ( [] );

				const edges = makeBuilder ( STRIP );
				edges.addEdge ( 0, 1 );
				const geometries = getGeometries ( edges.finish() );
				expect ( geometries.map ( ( g ) => g.primitives![0].topology ) ).to.deep.equal ( [ "line-list" ] );
			} );

			it ( "Should make lines from the edges, without lighting, and with only the vertices they use", function ()
			{
				const builder = makeBuilder ( STRIP, { normals: STRIP } );
				builder.addEdge ( 0, 1 );
				builder.addEdge ( 1, 4 );
				builder.addEdge ( 4, 0 );
				const [ geom ] = getGeometries ( builder.finish() );
				const prims = geom.primitives![0] as Indexed;
				expect ( prims.topology ).to.equal ( "line-list" );
				expect ( Array.from ( prims.indices!.values! ) ).to.deep.equal ( [ 0, 1,   1, 2,   2, 0 ] );
				expect ( Array.from ( geom.points!.values! ) ).to.deep.equal ( [ 0, 0, 0,   1, 0, 0,   1, 1, 0 ] );
				expect ( geom.normals ).to.be.null;
				expect ( geom.state!.shader ).to.equal ( SolidColor.instance );
			} );

			it ( "Should make lines and triangles in their own geometries", function ()
			{
				const builder = makeBuilder ( STRIP );
				builder.addFace ( [ 0, 1, 3 ] );
				builder.addEdge ( 1, 2 );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.map ( ( g ) => g.primitives![0].topology ) ).to.deep.equal ( [ "triangle-list", "line-list" ] );
				expect ( geometries[0].state!.shader ).to.equal ( FlatShading.instance );
				expect ( geometries[1].state!.shader ).to.equal ( SolidColor.instance );
			} );

			it ( "Should split the lines into geometries with at most the most vertices", function ()
			{
				// Five lines along the strip's edges use all six points. At most four
				// in a geometry means two geometries.
				const builder = makeBuilder ( STRIP, { maxVertices: 4 } );
				const edges = [ [ 0, 1 ], [ 1, 2 ], [ 3, 4 ], [ 4, 5 ], [ 0, 3 ] ];
				edges.forEach ( ( [ a, b ] ) => builder.addEdge ( a, b ) );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 2 );

				// The same lines, wherever they ended up.
				const lines = geometries.flatMap ( ( g ) =>
				{
					const points = Array.from ( g.points!.values! );
					expect ( points.length ).to.be.at.most ( 4 * 3 );
					const indices = Array.from ( ( g.primitives![0] as Indexed ).indices!.values! );
					const answer: string[] = [];
					for ( let i = 0; i < indices.length; i += 2 )
					{
						answer.push ( [ indices[i], indices[i + 1] ].map ( ( v ) => points.slice ( v * 3, v * 3 + 3 ).join ( "," ) ).join ( " " ) );
					}
					return answer;
				} );
				const expected = edges.map ( ( [ a, b ] ) => [ a, b ].map ( ( v ) => STRIP.slice ( v * 3, v * 3 + 3 ).join ( "," ) ).join ( " " ) );
				expect ( lines ).to.deep.equal ( expected );
			} );

			it ( "Should reject an edge index that is not a vertex", function ()
			{
				const builder = makeBuilder ( STRIP );
				for ( const bad of [ -1, 6, 1.5, NaN, Infinity ] )
				{
					expect ( getError ( () => builder.addEdge ( 0, bad ) ) ).to.equal (
						`PLY edge has vertex index ${bad}, but there are 6 vertices` );
					expect ( getError ( () => builder.addEdge ( bad, 0 ) ) ).to.include ( `index ${bad}` );
				}

				// Nothing should have been added.
				expect ( getGeometries ( builder.finish() ) ).to.deep.equal ( [] );
			} );

			it ( "Should split into geometries with at most the most vertices", function ()
			{
				const builder = makeBuilder ( STRIP, { maxVertices: 4 } );
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 2 );

				// The first two triangles use 4 vertices.
				const first = getArrays ( geometries[0] );
				expect ( first.points ).to.deep.equal ( [ 0, 0, 0,  1, 0, 0,  0, 1, 0,  1, 1, 0 ] );
				expect ( first.indices ).to.deep.equal ( [ 0, 1, 2,  1, 3, 2 ] );

				// The next two have their own copies of vertices 1 and 4.
				const second = getArrays ( geometries[1] );
				expect ( second.points ).to.deep.equal ( [ 1, 0, 0,  2, 0, 0,  1, 1, 0,  2, 1, 0 ] );
				expect ( second.indices ).to.deep.equal ( [ 0, 1, 2,  1, 3, 2 ] );
			} );

			it ( "Should draw the same triangles however they are split", function ()
			{
				// Make a grid of triangles, then add them in a shuffled order.
				const n = 10;
				const points: number[] = [];
				for ( let j = 0; j <= n; ++j )
				{
					for ( let i = 0; i <= n; ++i )
					{
						points.push ( i, j, ( i * j ) );
					}
				}
				const faces: number[][] = [];
				for ( let j = 0; j < n; ++j )
				{
					for ( let i = 0; i < n; ++i )
					{
						const a = ( j * ( n + 1 ) ) + i;
						faces.push ( [ a, a + 1, a + n + 2 ], [ a, a + n + 2, a + n + 1 ] );
					}
				}
				let seed = 12345;
				const random = () => ( ( seed = ( ( seed * 1103515245 ) + 12345 ) % 2147483648 ) / 2147483648 );
				for ( let i = faces.length - 1; i > 0; --i )
				{
					const j = Math.floor ( random() * ( i + 1 ) );
					[ faces[i], faces[j] ] = [ faces[j], faces[i] ];
				}

				// The triangles as their corner points, so they can be compared.
				const expected = faces.map ( ( face ) => face.map ( ( v ) => points.slice ( v * 3, v * 3 + 3 ) ).flat() );

				for ( const maxVertices of [ 3, 4, 5, 7, 16, 50, 1000 ] )
				{
					const builder = makeBuilder ( points, { maxVertices } );
					faces.forEach ( ( face ) => builder.addFace ( face ) );
					const actual: number[][] = [];
					for ( const geom of getGeometries ( builder.finish() ) )
					{
						const { points: p, indices } = getArrays ( geom );
						expect ( p.length / 3 ).to.be.at.most ( maxVertices );
						for ( let i = 0; i < indices.length; i += 3 )
						{
							actual.push ( indices.slice ( i, i + 3 ).map ( ( v ) => p.slice ( v * 3, v * 3 + 3 ) ).flat() );
						}
					}
					expect ( actual ).to.deep.equal ( expected );
				}
			} );

			it ( "Should split when a geometry has the most triangles", function ()
			{
				// With 3 vertices there is room for 12 triangles.
				const builder = makeBuilder ( STRIP, { maxVertices: 3 } );
				for ( let i = 0; i < 13; ++i )
				{
					builder.addTriangle ( 0, 1, 3 );
				}
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.map ( ( g ) => getArrays ( g ).indices.length ) ).to.deep.equal ( [ 36, 3 ] );
				expect ( getArrays ( geometries[1] ).points ).to.deep.equal ( [ 0, 0, 0,  1, 0, 0,  0, 1, 0 ] );
			} );

			it ( "Should count a vertex used twice in a triangle once", function ()
			{
				const builder = makeBuilder ( STRIP, { maxVertices: 3 } );
				builder.addTriangle ( 0, 1, 1 );
				builder.addTriangle ( 2, 2, 2 );
				builder.addTriangle ( 0, 2, 0 );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 1 );
				expect ( getArrays ( geometries[0] ).indices ).to.deep.equal ( [ 0, 1, 1,  2, 2, 2,  0, 2, 0 ] );
			} );

			it ( "Should share one state when given the color", function ()
			{
				const builder = makeBuilder ( STRIP, { maxVertices: 4 } );
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				const [ a, b ] = getGeometries ( builder.finish() );
				expect ( a.state ).to.equal ( b.state );
				const color = Array.from ( a.state!.attributes.values() ).find (
					( attr ) : attr is ColorAttribute => ( attr instanceof ColorAttribute ) );
				const actual = Array.from ( color!.color );
				[ 0.1, 0.2, 0.3, 1 ].forEach ( ( value, i ) => expect ( actual[i] ).to.be.closeTo ( value, 1e-6 ) );
			} );

			it ( "Should give each geometry a random color in a developer build, and gray otherwise", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, maxVertices: 4 } );
				builder.points.set ( STRIP );
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 2 );

				// Get the colors, and make sure the shading is the same.
				const colors = geometries.map ( ( geom ) =>
				{
					expect ( geom.state?.shader ).to.be.instanceOf ( FlatShading );
					const color = Array.from ( geom.state!.attributes.values() ).find (
						( attr ) : attr is ColorAttribute => ( attr instanceof ColorAttribute ) );
					return Array.from ( color!.color );
				} );

				if ( DEVELOPER_BUILD )
				{
					expect ( geometries[0].state ).to.not.equal ( geometries[1].state );
					expect ( colors[0] ).to.not.deep.equal ( colors[1] );
					colors.flat().forEach ( ( c ) => expect ( c ).to.be.within ( 0, 1 ) );
				}
				else
				{
					expect ( geometries[0].state ).to.equal ( geometries[1].state );
					expect ( colors[0] ).to.deep.equal ( [ 0.5, 0.5, 0.5, 1 ] );
				}
			} );

			it ( "Should make the colors linear, and copy the ones each geometry uses", function ()
			{
				const builder = makeColorBuilder ( 4 );
				const colors = builder.colors!;
				expect ( colors.length ).to.equal ( 24 );
				for ( let i = 0; i < 6; ++i )
				{
					expectClose ( colors.subarray ( i * 4, ( i + 1 ) * 4 ), getStripColor ( i ) );
				}

				// The triangles are split like the other tests: vertices 0, 1, 3, 4
				// and then 1, 2, 4, 5.
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				builder.addEdge ( 5, 0 );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.map ( ( g ) => g.primitives![0].topology ) ).to.deep.equal ( [ "triangle-list", "triangle-list", "line-list" ] );
				const [ a, b, lines ] = geometries;
				expectClose ( a.colors?.values, [ 0, 1, 3, 4 ].flatMap ( getStripColor ) );
				expectClose ( b.colors?.values, [ 1, 2, 4, 5 ].flatMap ( getStripColor ) );
				expectClose ( lines.colors?.values, [ 5, 0 ].flatMap ( getStripColor ) );
			} );

			it ( "Should use the colors for the points, without a copy when they fit in one geometry", function ()
			{
				const one = makeColorBuilder();
				const [ geom ] = getGeometries ( one.finish() );
				expect ( geom.colors!.values ).to.equal ( one.colors );

				const split = getGeometries ( makeColorBuilder ( 4 ).finish() );
				expectClose ( split[0].colors?.values, [ 0, 1, 2, 3 ].flatMap ( getStripColor ) );
				expectClose ( split[1].colors?.values, [ 4, 5 ].flatMap ( getStripColor ) );
			} );

			it ( "Should make the geometries white with vertex colors, even in a developer build", function ()
			{
				const builder = makeColorBuilder ( 4 );
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				builder.addEdge ( 0, 1 );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 3 );
				geometries.forEach ( ( g ) => expect ( getStateColor ( g ) ).to.deep.equal ( [ 1, 1, 1, 1 ] ) );
				expect ( geometries[0].state ).to.equal ( geometries[1].state );

				// The given color is used instead.
				const tinted = new MeshBuilder ( { numVertices: 1, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8" ], color: [ 0.1, 0.2, 0.3, 1 ] } );
				expectClose ( getStateColor ( getGeometries ( tinted.finish() )[0] ), [ 0.1, 0.2, 0.3, 1 ] );
			} );

			it ( "Should scale each type of color to its largest value, and clamp the ones out of range", function ()
			{
				const cases: [ ( "uint8" | "int8" | "uint16" | "int16" | "uint32" | "int32" | "float32" | "float64" ), number ][] = [
					[ "uint8", 255 ], [ "int8", 127 ], [ "uint16", 65535 ], [ "int16", 32767 ],
					[ "uint32", 4294967295 ], [ "int32", 2147483647 ], [ "float32", 1 ], [ "float64", 1 ],
				];
				for ( const [ type, full ] of cases )
				{
					const builder = new MeshBuilder ( { numVertices: 3, hasNormals: false, colorTypes: [ type, type, type ] } );
					builder.setColor ( 0, full, 0, full / 2 );
					builder.setColor ( 1, -full, 2 * full, full / 4 );
					builder.setColor ( 2, full / 10, full / 5, full * 0.9 );
					const expected = [
						1, 0, Color.sRGBToLinear ( ( "uint8" === type ) ? ( 128 / 255 ) : 0.5 ), 1,
						0, 1, Color.sRGBToLinear ( ( "uint8" === type ) ? ( 64 / 255 ) : 0.25 ), 1,
						...[ 0.1, 0.2, 0.9 ].map ( ( v ) => Color.sRGBToLinear ( ( "uint8" === type ) ? ( Math.round ( v * 255 ) / 255 ) : v ) ), 1,
					];
					expectClose ( builder.colors, expected );
				}
			} );

			it ( "Should have no colors when the file has none", function ()
			{
				const builder = makeBuilder ( STRIP );
				expect ( builder.colors ).to.be.null;
				builder.setColor ( 0, 1, 2, 3 ); // Does nothing.
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				getGeometries ( builder.finish() ).forEach ( ( g ) => expect ( g.colors ).to.be.null );
			} );

			it ( "Should give each face its color, and share a vertex only between faces of the same color", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, faceColorTypes: [ "uint8", "uint8", "uint8" ] } );
				builder.points.set ( STRIP );
				expect ( builder.colors ).to.be.null; // The vertices have none.
				builder.addFace ( [ 0, 1, 3 ], 3, [ 255, 0, 0 ] );
				builder.addFace ( [ 1, 4, 3 ], 3, [ 255, 0, 0 ] );
				builder.addFace ( [ 1, 2, 4 ], 3, [ 0, 0, 255 ] );
				builder.addFace ( [ 2, 5, 4 ], 3, [ 0, 0, 255 ] );
				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 1 );
				const [ geom ] = geometries;

				// Vertices 1 and 4 are used by both colors, so they have two copies.
				const { points, indices } = getArrays ( geom );
				expect ( points ).to.deep.equal ( [ 0, 1, 3, 4, 1, 2, 4, 5 ].flatMap ( ( i ) => STRIP.slice ( i * 3, i * 3 + 3 ) ) );
				expect ( indices ).to.deep.equal ( [ 0, 1, 2,  1, 3, 2,  4, 5, 6,  5, 7, 6 ] );
				const red = [ 1, 0, 0, 1 ];
				const blue = [ 0, 0, 1, 1 ];
				expectClose ( geom.colors?.values, [ red, red, red, red, blue, blue, blue, blue ].flat() );
				expect ( getStateColor ( geom ) ).to.deep.equal ( [ 1, 1, 1, 1 ] );
			} );

			it ( "Should use the face colors instead of the vertex colors, and white for a face without one", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false,
					colorTypes: [ "uint8", "uint8", "uint8" ], faceColorTypes: [ "float32", "float32", "float32" ] } );
				builder.points.set ( STRIP );
				for ( let i = 0; i < 6; ++i )
				{
					builder.setColor ( i, 10 * i, 20 * i, 30 * i );
				}
				builder.addFace ( [ 0, 1, 3 ], 3, [ 0.5, 0, 1 ] );
				builder.addFace ( [ 1, 4, 3 ] );
				builder.addTriangle ( 1, 2, 4, [ 0, 1, 0 ] );

				// The edges have no colors of their own, so they use the vertices'.
				builder.addEdge ( 5, 0 );

				const [ triangles, lines ] = getGeometries ( builder.finish() );
				const purple = [ Color.sRGBToLinear ( 0.5 ), 0, 1, 1 ];
				const white = [ 1, 1, 1, 1 ];
				const green = [ 0, 1, 0, 1 ];
				expect ( getArrays ( triangles ).indices ).to.deep.equal ( [ 0, 1, 2,  3, 4, 5,  6, 7, 8 ] );
				expectClose ( triangles.colors?.values, [ purple, purple, purple, white, white, white, green, green, green ].flat() );
				expectClose ( lines.colors?.values, [ 5, 0 ].flatMap ( getStripColor ) );
			} );

			it ( "Should count the copies a face's color needs when deciding to start a new geometry", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, faceColorTypes: [ "uint8", "uint8", "uint8" ], maxVertices: 4 } );
				builder.points.set ( STRIP );
				builder.addFace ( [ 0, 1, 3 ], 3, [ 255, 0, 0 ] );

				// This one needs a copy of vertices 1 and 3, and vertex 4, which
				// is too many for the first geometry.
				builder.addFace ( [ 1, 4, 3 ], 3, [ 0, 0, 255 ] );

				// This one fits in the second geometry, with only vertex 5 new.
				builder.addFace ( [ 4, 5, 3 ], 3, [ 0, 0, 255 ] );

				const geometries = getGeometries ( builder.finish() );
				expect ( geometries.length ).to.equal ( 2 );
				const [ a, b ] = geometries.map ( getArrays );
				expect ( a.points ).to.deep.equal ( [ 0, 1, 3 ].flatMap ( ( i ) => STRIP.slice ( i * 3, i * 3 + 3 ) ) );
				expect ( b.points ).to.deep.equal ( [ 1, 4, 3, 5 ].flatMap ( ( i ) => STRIP.slice ( i * 3, i * 3 + 3 ) ) );
				expect ( b.indices ).to.deep.equal ( [ 0, 1, 2,  1, 3, 2 ] );
				expectClose ( geometries[0].colors?.values, [ 1, 0, 0, 1,  1, 0, 0, 1,  1, 0, 0, 1 ] );
				expectClose ( geometries[1].colors?.values, [ 0, 0, 1, 1,  0, 0, 1, 1,  0, 0, 1, 1,  0, 0, 1, 1 ] );
			} );

			it ( "Should give each edge its color, and copy a vertex used with two colors", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, edgeColorTypes: [ "float32", "float32", "float32" ] } );
				builder.points.set ( STRIP );
				builder.addEdge ( 0, 1, [ 1, 0, 0 ] );
				builder.addEdge ( 1, 2, [ 0, 1, 0 ] );
				builder.addEdge ( 2, 5, [ 0, 1, 0 ] );
				builder.addEdge ( 5, 0 );
				const [ lines ] = getGeometries ( builder.finish() );
				const prims = lines.primitives![0] as Indexed;
				expect ( prims.topology ).to.equal ( "line-list" );
				expect ( Array.from ( prims.indices!.values! ) ).to.deep.equal ( [ 0, 1,  2, 3,  3, 4,  5, 6 ] );
				expect ( Array.from ( lines.points!.values! ) ).to.deep.equal ( [ 0, 1, 1, 2, 5, 5, 0 ].flatMap ( ( i ) => STRIP.slice ( i * 3, i * 3 + 3 ) ) );
				const red = [ 1, 0, 0, 1 ];
				const green = [ 0, 1, 0, 1 ];
				const white = [ 1, 1, 1, 1 ];
				expectClose ( lines.colors?.values, [ red, red, green, green, green, white, white ].flat() );
				expect ( getStateColor ( lines ) ).to.deep.equal ( white );
			} );

			it ( "Should make white only what has colors", function ()
			{
				const white = [ 1, 1, 1, 1 ];
				const uchar: [ "uint8", "uint8", "uint8" ] = [ "uint8", "uint8", "uint8" ];

				// With face colors, the triangles are white, but not the lines.
				const faces = new MeshBuilder ( { numVertices: 6, hasNormals: false, faceColorTypes: uchar } );
				faces.points.set ( STRIP );
				faces.addFace ( [ 0, 1, 3 ], 3, [ 1, 2, 3 ] );
				faces.addEdge ( 0, 1 );
				const [ triangles, lines ] = getGeometries ( faces.finish() );
				expect ( getStateColor ( triangles ) ).to.deep.equal ( white );
				expect ( getStateColor ( lines ) ).to.not.deep.equal ( white );
				expect ( triangles.colors ).to.not.be.null;
				expect ( lines.colors ).to.be.null;

				// With edge colors, the lines are white, but not the triangles,
				// nor the points when there are no faces or edges.
				const edges = new MeshBuilder ( { numVertices: 6, hasNormals: false, edgeColorTypes: uchar } );
				edges.points.set ( STRIP );
				edges.addFace ( [ 0, 1, 3 ] );
				edges.addEdge ( 0, 1, [ 1, 2, 3 ] );
				const [ t, l ] = getGeometries ( edges.finish() );
				expect ( getStateColor ( t ) ).to.not.deep.equal ( white );
				expect ( getStateColor ( l ) ).to.deep.equal ( white );
				const points = new MeshBuilder ( { numVertices: 6, hasNormals: false, edgeColorTypes: uchar } );
				points.points.set ( STRIP );
				const [ p ] = getGeometries ( points.finish() );
				expect ( p.primitives![0].topology ).to.equal ( "point-list" );
				expect ( getStateColor ( p ) ).to.not.deep.equal ( white );
			} );

			it ( "Should scale the alpha without making it linear, and clamp it", function ()
			{
				const uchar = new MeshBuilder ( { numVertices: 4, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8", "uint8" ] } );
				uchar.setColor ( 0, 255, 255, 255, 128 );
				uchar.setColor ( 1, 255, 255, 255, -5 );
				uchar.setColor ( 2, 255, 255, 255, 300 );
				uchar.setColor ( 3, 255, 255, 255 ); // Not given, so full.
				expectClose ( [ 0, 1, 2, 3 ].map ( ( i ) => uchar.colors![( i * 4 ) + 3] ), [ 128 / 255, 0, 1, 1 ] );

				const float = new MeshBuilder ( { numVertices: 1, hasNormals: false, colorTypes: [ "float32", "float32", "float32", "float32" ] } );
				float.setColor ( 0, 0.5, 0.5, 0.5, 0.5 );
				expectClose ( float.colors, [ Color.sRGBToLinear ( 0.5 ), Color.sRGBToLinear ( 0.5 ), Color.sRGBToLinear ( 0.5 ), 0.5 ] );

				// Without the alpha's type, it's ignored.
				const none = new MeshBuilder ( { numVertices: 1, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8" ] } );
				none.setColor ( 0, 255, 255, 255, 0 );
				expect ( none.colors![3] ).to.equal ( 1 );
			} );

			it ( "Should put the see-through triangles in geometries of their own, drawn back faces first", function ()
			{
				// Vertex 4 is see-through, so all but the first triangle are.
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8", "uint8" ] } );
				builder.points.set ( STRIP );
				for ( let i = 0; i < 6; ++i )
				{
					builder.setColor ( i, 255, 255, 255, ( ( 4 === i ) ? 128 : 255 ) );
				}
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				const drawn = getDrawn ( builder.finish() );
				expect ( drawn.length ).to.equal ( 3 );
				const [ opaque, back, front ] = drawn;

				// The opaque triangle is drawn as before.
				expect ( getArrays ( opaque.geom ).indices.length ).to.equal ( 3 );
				expect ( isSeeThrough ( opaque.state ) ).to.be.false;
				expect ( opaque.state!.shader ).to.equal ( FlatShading.instance );

				// The others are one geometry, drawn twice.
				expect ( back.geom ).to.equal ( front.geom );
				expect ( getArrays ( back.geom ).indices.length ).to.equal ( 9 );
				expect ( back.geom.state ).to.be.null;
				expect ( isSeeThrough ( back.state ) ).to.be.true;
				expect ( isSeeThrough ( front.state ) ).to.be.true;
				expect ( getCullMode ( back.state ) ).to.equal ( "front" );
				expect ( getCullMode ( front.state ) ).to.equal ( "back" );
				expect ( back.state!.shader ).to.equal ( FlatShading.instance );
				expect ( getStateColor ( opaque.geom ) ).to.deep.equal ( [ 1, 1, 1, 1 ] );
				const color = back.state!.getAttribute ( ColorAttribute.getClassName() ) as ColorAttribute;
				expect ( Array.from ( color.color ) ).to.deep.equal ( [ 1, 1, 1, 1 ] );

				// The see-through vertex keeps its alpha.
				const colors = back.geom.colors!.values!;
				const alphas = Array.from ( { length: colors.length / 4 }, ( _, i ) => colors[( i * 4 ) + 3] );
				expect ( alphas.filter ( ( a ) => ( a < 1 ) ).length ).to.equal ( 1 );
			} );

			it ( "Should use a face's alpha instead of its vertices'", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false,
					colorTypes: [ "uint8", "uint8", "uint8", "uint8" ], faceColorTypes: [ "uint8", "uint8", "uint8", "uint8" ] } );
				builder.points.set ( STRIP );
				for ( let i = 0; i < 6; ++i )
				{
					builder.setColor ( i, 255, 255, 255, 0 ); // All see-through.
				}
				builder.addFace ( [ 0, 1, 3 ], 3, [ 255, 0, 0, 255 ] ); // Opaque.
				builder.addFace ( [ 1, 4, 3 ], 3, [ 255, 0, 0, 100 ] ); // See-through.
				builder.addFace ( [ 1, 2, 4 ], 3, [ 255, 0, 0 ] ); // Without its alpha, it's full.
				const drawn = getDrawn ( builder.finish() );
				expect ( drawn.length ).to.equal ( 3 );
				expect ( getArrays ( drawn[0].geom ).indices.length ).to.equal ( 6 );
				expect ( isSeeThrough ( drawn[0].state ) ).to.be.false;
				expect ( getArrays ( drawn[1].geom ).indices.length ).to.equal ( 3 );
				expect ( isSeeThrough ( drawn[1].state ) ).to.be.true;
				expectClose ( drawn[1].geom.colors?.values, [ 1, 0, 0, 100 / 255,  1, 0, 0, 100 / 255,  1, 0, 0, 100 / 255 ] );
			} );

			it ( "Should put the see-through lines in geometries of their own, drawn without lighting", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, edgeColorTypes: [ "float32", "float32", "float32", "float32" ] } );
				builder.points.set ( STRIP );
				builder.addEdge ( 0, 1, [ 1, 0, 0, 1 ] );
				builder.addEdge ( 1, 2, [ 1, 0, 0, 0.25 ] );
				builder.addEdge ( 2, 5, [ 1, 0, 0, 0.25 ] );
				const drawn = getDrawn ( builder.finish() );
				expect ( drawn.length ).to.equal ( 2 );
				const [ opaque, seeThrough ] = drawn;
				expect ( isSeeThrough ( opaque.state ) ).to.be.false;
				expect ( isSeeThrough ( seeThrough.state ) ).to.be.true;
				expect ( seeThrough.state ).to.equal ( seeThrough.geom.state );
				expect ( seeThrough.state!.shader ).to.equal ( SolidColor.instance );
				expect ( getCullMode ( seeThrough.state ) ).to.be.null;
				const prims = seeThrough.geom.primitives![0] as Indexed;
				expect ( prims.topology ).to.equal ( "line-list" );
				expect ( Array.from ( prims.indices!.values! ) ).to.deep.equal ( [ 0, 1,  1, 2 ] );
			} );

			it ( "Should split the points into opaque and see-through ones, and copy them only when they're mixed", function ()
			{
				const make = ( alphas: number[], maxVertices?: number ) =>
				{
					const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8", "uint8" ], maxVertices } );
					builder.points.set ( STRIP );
					alphas.forEach ( ( a, i ) => builder.setColor ( i, 255, 255, 255, a ) );
					return builder;
				};

				// All opaque, or all see-through, uses the arrays without a copy.
				for ( const alpha of [ 255, 10 ] )
				{
					const builder = make ( [ alpha, alpha, alpha, alpha, alpha, alpha ] );
					const drawn = getDrawn ( builder.finish() );
					expect ( drawn.length ).to.equal ( 1 );
					expect ( drawn[0].geom.points!.values ).to.equal ( builder.points );
					expect ( drawn[0].geom.colors!.values ).to.equal ( builder.colors );
					expect ( isSeeThrough ( drawn[0].state ) ).to.equal ( alpha < 255 );
				}

				// Mixed, each kind gets a copy of its vertices.
				const mixed = getDrawn ( make ( [ 255, 10, 255, 10, 10, 255 ] ).finish() );
				expect ( mixed.length ).to.equal ( 2 );
				const [ opaque, seeThrough ] = mixed;
				const pointsOf = ( indices: number[] ) => indices.flatMap ( ( i ) => STRIP.slice ( i * 3, ( i * 3 ) + 3 ) );
				expect ( Array.from ( opaque.geom.points!.values! ) ).to.deep.equal ( pointsOf ( [ 0, 2, 5 ] ) );
				expect ( Array.from ( seeThrough.geom.points!.values! ) ).to.deep.equal ( pointsOf ( [ 1, 3, 4 ] ) );
				expect ( ( opaque.geom.primitives![0] as Arrays ).count ).to.equal ( 3 );
				expect ( isSeeThrough ( opaque.state ) ).to.be.false;
				expect ( isSeeThrough ( seeThrough.state ) ).to.be.true;
				expect ( seeThrough.state!.shader ).to.equal ( SolidColor.instance );
				expectClose ( seeThrough.geom.colors?.values, [ 1, 1, 1, 10 / 255,  1, 1, 1, 10 / 255,  1, 1, 1, 10 / 255 ] );

				// And split into geometries of at most the most vertices.
				const split = getDrawn ( make ( [ 255, 10, 255, 255, 10, 255 ], 3 ).finish() );
				expect ( split.map ( ( d ) => ( d.geom.primitives![0] as Arrays ).count ) ).to.deep.equal ( [ 3, 1, 2 ] );
				expect ( split.map ( ( d ) => isSeeThrough ( d.state ) ) ).to.deep.equal ( [ false, false, true ] );
				expect ( Array.from ( split[1].geom.points!.values! ) ).to.deep.equal ( pointsOf ( [ 5 ] ) );
				expect ( Array.from ( split[2].geom.points!.values! ) ).to.deep.equal ( pointsOf ( [ 1, 4 ] ) );
			} );

			it ( "Should share the see-through states between geometries", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8", "uint8" ], maxVertices: 4 } );
				builder.points.set ( STRIP );
				for ( let i = 0; i < 6; ++i )
				{
					builder.setColor ( i, 255, 255, 255, 128 );
				}
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				const drawn = getDrawn ( builder.finish() );
				expect ( drawn.length ).to.equal ( 4 ); // Two geometries, each drawn twice.
				expect ( drawn[0].geom ).to.not.equal ( drawn[2].geom );
				expect ( drawn[0].state ).to.equal ( drawn[2].state );
				expect ( drawn[1].state ).to.equal ( drawn[3].state );
				expect ( drawn[0].state ).to.not.equal ( drawn[1].state );
			} );

			it ( "Should draw everything as before when all the alpha is full", function ()
			{
				const builder = new MeshBuilder ( { numVertices: 6, hasNormals: false, colorTypes: [ "uint8", "uint8", "uint8", "uint8" ],
					faceColorTypes: [ "uint8", "uint8", "uint8", "uint8" ] } );
				builder.points.set ( STRIP );
				for ( let i = 0; i < 6; ++i )
				{
					builder.setColor ( i, 255, 255, 255, 255 );
				}
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face, 3, [ 0, 255, 0, 255 ] ) );
				builder.addEdge ( 0, 5 );
				const drawn = getDrawn ( builder.finish() );
				expect ( drawn.length ).to.equal ( 2 );
				drawn.forEach ( ( d ) => expect ( isSeeThrough ( d.state ) ).to.be.false );
				drawn.forEach ( ( d ) => expect ( d.state?.getAttribute ( Depth.getClassName() ) ).to.be.null );
			} );

			it ( "Should have the bounds of all the points used", function ()
			{
				const builder = makeBuilder ( STRIP );
				builder.addFace ( [ 0, 1, 4 ] );
				const scene = builder.finish();
				const box = getGeometries ( scene )[0].box;
				expect ( Array.from ( box.min ) ).to.deep.equal ( [ 0, 0, 0 ] );
				expect ( Array.from ( box.max ) ).to.deep.equal ( [ 1, 1, 0 ] );
				expect ( scene.bounds.valid ).to.be.true;
			} );

			it ( "Should reject an index that is not a vertex", function ()
			{
				const builder = makeBuilder ( STRIP );
				for ( const bad of [ -1, 6, 1.5, NaN, Infinity ] )
				{
					expect ( getError ( () => builder.addTriangle ( 0, 1, bad ) ) ).to.equal (
						`PLY face has vertex index ${bad}, but there are 6 vertices` );
					expect ( getError ( () => builder.addFace ( [ bad, 0, 1 ] ) ) ).to.include ( `index ${bad}` );
				}

				// Nothing should have been added.
				expect ( getGeometries ( builder.finish() ) ).to.deep.equal ( [] );
			} );

			it ( "Should reject bad input", function ()
			{
				for ( const bad of [ -1, 1.5, NaN ] )
				{
					expect ( getError ( () => new MeshBuilder ( { numVertices: bad, hasNormals: false } ) ) ).to.equal (
						`Invalid number of vertices: ${bad}` );
				}
				for ( const bad of [ 2, 0, -1, 3.5, NaN, Infinity ] )
				{
					expect ( getError ( () => new MeshBuilder ( { numVertices: 3, hasNormals: false, maxVertices: bad } ) ) ).to.equal (
						`The most vertices in one geometry has to be an integer of at least 3, not ${bad}` );
				}
			} );
		} );

		describe ( "Setting", function ()
		{
			// Put the setting back after each test.
			let saved = 0;
			beforeEach ( function ()
			{
				saved = MeshBuilder.maxVerticesPerGeometry;
			} );
			afterEach ( function ()
			{
				MeshBuilder.maxVerticesPerGeometry = saved;
			} );

			it ( "Should default to room for many vertices", function ()
			{
				expect ( PLY_MAX_VERTICES_FOR_16_BIT_INDICES ).to.equal ( 65536 );
				expect ( PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY ).to.equal ( 1048576 );
				expect ( MeshBuilder.maxVerticesPerGeometry ).to.equal ( PLY_DEFAULT_MAX_VERTICES_PER_GEOMETRY );
			} );

			it ( "Should be used by the builders made after it changes", function ()
			{
				const before = makeBuilder ( STRIP );
				MeshBuilder.maxVerticesPerGeometry = 4;
				expect ( MeshBuilder.maxVerticesPerGeometry ).to.equal ( 4 );
				const after = makeBuilder ( STRIP );
				for ( const builder of [ before, after ] )
				{
					STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				}
				expect ( getGeometries ( before.finish() ).length ).to.equal ( 1 );
				expect ( getGeometries ( after.finish() ).length ).to.equal ( 2 );
			} );

			it ( "Should be overridden by the builder's input", function ()
			{
				MeshBuilder.maxVerticesPerGeometry = 3;
				const builder = makeBuilder ( STRIP, { maxVertices: 100 } );
				STRIP_FACES.forEach ( ( face ) => builder.addFace ( face ) );
				expect ( getGeometries ( builder.finish() ).length ).to.equal ( 1 );
			} );

			it ( "Should make big geometries with 32-bit indices when it is more than 65536, and only 16-bit ones otherwise", function ()
			{
				const numVertices = 70000;
				const getIndices = ( geom: Geometry ) => ( geom.primitives![0] as Indexed ).indices!.values;

				MeshBuilder.maxVerticesPerGeometry = PLY_MAX_VERTICES_FOR_16_BIT_INDICES + 1;
				const big = new MeshBuilder ( { numVertices, hasNormals: false } );
				addTrianglesThrough ( big, numVertices );
				const bigGeometries = getGeometries ( big.finish() );
				expect ( bigGeometries.length ).to.equal ( 2 );
				expect ( getIndices ( bigGeometries[0] ) ).to.be.instanceOf ( Uint32Array );
				expect ( getIndices ( bigGeometries[1] ) ).to.be.instanceOf ( Uint16Array ); // What's left.

				MeshBuilder.maxVerticesPerGeometry = PLY_MAX_VERTICES_FOR_16_BIT_INDICES;
				const small = new MeshBuilder ( { numVertices, hasNormals: false } );
				addTrianglesThrough ( small, numVertices );
				const smallGeometries = getGeometries ( small.finish() );
				expect ( smallGeometries.length ).to.equal ( 2 );
				smallGeometries.forEach ( ( geom ) => expect ( getIndices ( geom ) ).to.be.instanceOf ( Uint16Array ) );
			} );

			it ( "Should reject a value that is not an integer of at least 3", function ()
			{
				MeshBuilder.maxVerticesPerGeometry = 1000;
				for ( const bad of [ 2, 0, -1, 3.5, NaN, Infinity ] )
				{
					expect ( getError ( () => { MeshBuilder.maxVerticesPerGeometry = bad; } ) ).to.equal (
						`The most vertices in one geometry has to be an integer of at least 3, not ${bad}` );
				}
				expect ( MeshBuilder.maxVerticesPerGeometry ).to.equal ( 1000 );
			} );
		} );
	} );
}
