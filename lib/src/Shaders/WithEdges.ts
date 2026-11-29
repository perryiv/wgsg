///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Base class for lighting shaders that also draw the triangle edges.
//
//	Each corner of a triangle gets a barycentric coordinate, (1,0,0), (0,1,0),
//	or (0,0,1). Near an edge one of the interpolated components goes to zero,
//	and the fragment shader colors those pixels. To give each corner its own
//	coordinate when vertices are shared, the vertex shader reads the indices
//	and points from storage buffers (vertex pulling), and the geometry is
//	drawn without index or vertex buffers.
//
//	It draws triangle lists and strips. Either way, it's drawn as a list,
//	three corners for each triangle, and for a strip the vertex shader finds
//	each corner's place in the strip.
//
//	The shader code for each derived class must start with Edges.wgsl.
//
///////////////////////////////////////////////////////////////////////////////

import { Device } from "../Tools";
import { Color } from "../Math/Color";
import { vec4 } from "gl-matrix";
import { Lighting as BaseClass, type ILightingInput } from "./Lighting";
import type { IPipelineOptions, IPulledVerticesInput, IVertexArrayName } from "./ShaderBase";
import type { IVector4 } from "../Types";


///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export type IWithEdgesInput = ILightingInput;

interface IPulledVerticesData
{
	bindGroup: GPUBindGroup;
	indices: GPUBuffer;
	points: GPUBuffer;
	normals: ( GPUBuffer | null );
	colors: GPUBuffer;
	texCoords: GPUBuffer;
}


///////////////////////////////////////////////////////////////////////////////
//
//	How the vertex shader reads the indices. This is passed to the shader as
//	the first instance, which it gets as the instance index. There is only
//	ever one instance, so this does not need a buffer.
//
///////////////////////////////////////////////////////////////////////////////

export const PULLED_INDICES_NONE = 0;
export const PULLED_INDICES_UINT16 = 1;
export const PULLED_INDICES_UINT32 = 2;

// Added to the above when there are vertex colors.
export const PULLED_COLORS = 4;

// Added to the above when there are texture coordinates.
export const PULLED_TEX_COORDS = 8;

// Added to the above when the primitives are a triangle strip. The vertex
// shader still draws three corners for each triangle, and finds each
// corner's place in the strip.
export const PULLED_STRIP = 16;

// Added to the above when the strip starts on an odd vertex. Every other
// triangle of a strip is turned around, counting from the strip's start,
// but the shader counts the triangles from the start of the buffers.
export const PULLED_STRIP_ODD = 32;

// The bind group with the buffers that the vertices are pulled from.
export const PULLED_VERTICES_BIND_GROUP = 3;


///////////////////////////////////////////////////////////////////////////////
/**
 * Base class for lighting shaders that also draw the triangle edges.
 * @abstract
 */
///////////////////////////////////////////////////////////////////////////////

export abstract class WithEdges extends BaseClass
{
	#edgeColor: IVector4 = [ ...Color.black ];
	#edgeWidth = 1.0;
	#verticesLayout: ( GPUBindGroupLayout | null ) = null;
	#pulled = new WeakMap < object, IPulledVerticesData >();
	#warned = false;

	/**
	 * Construct the class.
	 * @abstract
	 * @param {IWithEdgesInput} input - The input.
	 */
	protected constructor ( input: Readonly<IWithEdgesInput> )
	{
		super ( input );
	}

	/**
	 * Release the GPU objects. The layouts and bind groups are made again
	 * when needed.
	 */
	public override releaseGpuObjects() : void
	{
		this.#verticesLayout = null;
		this.#pulled = new WeakMap();
		super.releaseGpuObjects();
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Shaders.WithEdges";
	}

	/**
	 * Return the edge color.
	 * @returns {IVector4} The edge color.
	 */
	public get edgeColor () : IVector4
	{
		return [ ...this.#edgeColor ];
	}

	/**
	 * Set the edge color.
	 * @param {IVector4} color - The edge color.
	 */
	public set edgeColor ( color: Readonly<IVector4> )
	{
		vec4.copy ( this.#edgeColor, color );
		this.materialChanged();
	}

	/**
	 * Return the edge width.
	 * @returns {number} The edge width in pixels.
	 */
	public get edgeWidth () : number
	{
		return this.#edgeWidth;
	}

	/**
	 * Set the edge width.
	 * @param {number} width - The edge width in pixels.
	 */
	public set edgeWidth ( width: number )
	{
		if ( !( width >= 0 ) )
		{
			throw new Error ( `Invalid edge width: ${width}` );
		}
		this.#edgeWidth = width;
		this.materialChanged();
	}

	// This shader pulls the vertices from storage buffers.
	public override readonly pullsVertices: boolean = true;

	/**
	 * This shader reads the corners of each triangle, so it only draws
	 * triangle lists and strips.
	 * @param {GPUPrimitiveTopology} topology - The topology.
	 * @returns {boolean} True if it's a triangle list or strip.
	 */
	public override supportsTopology ( topology: GPUPrimitiveTopology ) : boolean
	{
		return ( ( "triangle-list" === topology ) || ( "triangle-strip" === topology ) );
	}

	/**
	 * Make the pipeline. It always draws a triangle list, even for a strip,
	 * because the vertex shader draws three corners for each triangle, and
	 * reads the strip itself. So there is no strip index format either.
	 * @param {IPipelineOptions} options - The pipeline options.
	 * @returns {GPURenderPipeline} The render pipeline.
	 */
	protected override makePipeline ( options: Readonly<IPipelineOptions> ) : GPURenderPipeline
	{
		const { stripIndexFormat, ...rest } = options;
		void stripIndexFormat;
		return super.makePipeline ( { ...rest, topology: "triangle-list" } );
	}

	// Does the shader read the normal vectors?
	protected abstract readonly usesNormals: boolean;

	/**
	 * Get the number of 4-byte values in the material's uniforms. The edge
	 * color, the edge width, and three unused values so that the size is a
	 * multiple of 16 bytes, like the struct in the shader code.
	 * @returns {number} The number of 4-byte values.
	 */
	protected override get numMaterialValues () : number
	{
		return ( super.numMaterialValues + 4 + 1 + 3 );
	}

	/**
	 * Return the material's uniform values, in the same order as the
	 * "Material" struct in the shader code.
	 * @returns {ArrayBuffer} The uniform values.
	 */
	protected override makeMaterialUniforms () : ArrayBuffer
	{
		const uniforms = super.makeMaterialUniforms();
		const floats = new Float32Array ( uniforms );
		const start = super.numMaterialValues;
		floats.set ( this.#edgeColor, start );
		floats[start + 4] = this.#edgeWidth;
		return uniforms;
	}

	/**
	 * Get the layout of the bind group with the buffers that the vertices are
	 * pulled from.
	 * @returns {GPUBindGroupLayout} The bind group layout.
	 */
	protected get verticesLayout () : GPUBindGroupLayout
	{
		if ( !this.#verticesLayout )
		{
			const buffer: GPUBufferBindingLayout = { type: "read-only-storage" };
			const visibility = GPUShaderStage.VERTEX;
			const entries: GPUBindGroupLayoutEntry[] = [
				{ binding: 0, visibility, buffer }, // Indices
				{ binding: 1, visibility, buffer }, // Points
			];
			if ( this.usesNormals )
			{
				entries.push ( { binding: 2, visibility, buffer } ); // Normals
			}
			entries.push ( { binding: 3, visibility, buffer } ); // Colors
			entries.push ( { binding: 4, visibility, buffer } ); // Texture coordinates
			this.#verticesLayout = Device.instance.device.createBindGroupLayout ( {
				label: `Bind group layout for pulled vertices in shader ${this.type}`,
				entries,
			} );
		}
		return this.#verticesLayout;
	}

	/**
	 * Get the bind group layouts. After the camera, material, and object
	 * comes group 3, with the buffers that the vertices are pulled from.
	 * @returns {GPUBindGroupLayout[]} The bind group layouts.
	 */
	protected override get bindGroupLayouts () : GPUBindGroupLayout[]
	{
		return [ ...super.bindGroupLayouts, this.verticesLayout ];
	}

	/**
	 * Set the bind group with the buffers that the vertices are pulled from.
	 * @param {GPURenderPassEncoder} pass - The render pass encoder.
	 * @param {IPulledVerticesInput} input - The geometry, its indices if any,
	 * and an object that identifies the primitives, for caching.
	 * @returns {number | null} The value to pass as the first instance when
	 * drawing, or null if the vertices cannot be drawn.
	 */
	public override setPulledVertices ( pass: Readonly<GPURenderPassEncoder>, input: Readonly<IPulledVerticesInput> ) : ( number | null )
	{
		// Shortcuts.
		const { geometry, indices, topology, first, key } = input;

		// We need points.
		const points = geometry.points?.buffer;
		if ( !points )
		{
			return null;
		}

		// We need normals if the shader uses them.
		const normals = ( this.usesNormals ? ( geometry.normals?.buffer ?? null ) : null );
		if ( this.usesNormals && !normals )
		{
			return null;
		}

		// Get the index buffer and how to read it. Without indices the binding
		// still needs a buffer, so use the points, which the shader won't read.
		let indexBuffer = points;
		let mode = PULLED_INDICES_NONE;
		if ( indices )
		{
			const buffer = indices.buffer;
			if ( !buffer )
			{
				return null;
			}
			indexBuffer = buffer;
			mode = ( ( 2 === indices.values?.BYTES_PER_ELEMENT ) ? PULLED_INDICES_UINT16 : PULLED_INDICES_UINT32 );
		}

		// A strip's corners are found in the shader.
		if ( "triangle-strip" === topology )
		{
			mode += PULLED_STRIP;
			if ( 1 === ( first % 2 ) )
			{
				mode += PULLED_STRIP_ODD;
			}
		}

		// Get the colors, if there is one for each point. Without them the
		// binding still needs a buffer, so use the points, which the shader
		// won't read.
		let colors = points;
		if ( geometry.hasVertexColors )
		{
			const buffer = geometry.colors?.buffer;
			if ( !buffer )
			{
				return null;
			}
			colors = buffer;
			mode += PULLED_COLORS;
		}

		// The same for the texture coordinates.
		let texCoords = points;
		if ( geometry.hasTexCoords )
		{
			const buffer = geometry.texCoords?.buffer;
			if ( !buffer )
			{
				return null;
			}
			texCoords = buffer;
			mode += PULLED_TEX_COORDS;
		}

		// Use the bind group we made before if the buffers are the same.
		let data = this.#pulled.get ( key );
		if ( ( data?.indices !== indexBuffer ) || ( data.points !== points ) || ( data.normals !== normals ) ||
			( data.colors !== colors ) || ( data.texCoords !== texCoords ) )
		{
			// Each buffer has to fit in one storage buffer binding.
			const { device } = Device.instance;
			const maxSize = device.limits.maxStorageBufferBindingSize;
			const tooBig = [ indexBuffer, points, normals, colors, texCoords ].find (
				( buffer ) => ( ( buffer?.size ?? 0 ) > maxSize ) );
			if ( tooBig )
			{
				if ( !this.#warned )
				{
					this.#warned = true;
					console.warn ( `Cannot draw triangle edges of a ${tooBig.size} byte buffer, ` +
						`because the limit for storage buffers is ${maxSize} bytes` );
				}
				return null;
			}

			// Make the bind group.
			const entries: GPUBindGroupEntry[] = [
				{ binding: 0, resource: { buffer: indexBuffer } },
				{ binding: 1, resource: { buffer: points } },
			];
			if ( normals )
			{
				entries.push ( { binding: 2, resource: { buffer: normals } } );
			}
			entries.push ( { binding: 3, resource: { buffer: colors } } );
			entries.push ( { binding: 4, resource: { buffer: texCoords } } );
			const bindGroup = device.createBindGroup ( {
				label: `Bind group for pulled vertices in shader ${this.type}`,
				layout: this.verticesLayout,
				entries,
			} );

			// Save it for next time.
			data = { bindGroup, indices: indexBuffer, points, normals, colors, texCoords };
			this.#pulled.set ( key, data );
		}

		// Use the bind group.
		pass.setBindGroup ( PULLED_VERTICES_BIND_GROUP, data.bindGroup );

		// Return how the vertex shader should read the indices and colors.
		return mode;
	}

	/**
	 * Get the geometry's arrays that the pipeline reads as vertex buffers:
	 * none, because the vertex shader reads them from storage buffers.
	 * @param {IPipelineOptions} options - The pipeline options.
	 * @returns {IVertexArrayName[]} The arrays.
	 */
	public getVertexArrays ( options: Readonly<IPipelineOptions> ) : IVertexArrayName[]
	{
		void options;
		return [];
	}
}
