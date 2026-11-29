///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Shader class that renders with Phong shading.
//	https://webgpufundamentals.org/webgpu/lessons/webgpu-lighting-directional.html
//
///////////////////////////////////////////////////////////////////////////////

import { Lighting as BaseClass } from "./Lighting";
import { State } from "../Scene";
import type { IPipelineOptions, IVertexArrayName } from "./ShaderBase";
import { makeSingleton } from "../Tools/Singleton";
import code from "./PhongShading.wgsl?raw";
import lighting from "./Lighting.wgsl?raw";


///////////////////////////////////////////////////////////////////////////////
/**
 * Class that contains the shader code.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class PhongShading extends BaseClass
{
	static readonly #singleton = makeSingleton ( () => new PhongShading() );

	/**
	 * Construct the class.
	 * @class
	 */
	protected constructor()
	{
		super ( {
			code: ( lighting + code )
		} );
	}

	/**
	 * Get the singleton instance.
	 * @returns {PhongShading} The singleton instance.
	 */
	public static get instance () : PhongShading
	{
		return PhongShading.#singleton.get();
	}

	/**
	 * Destroy the singleton instance.
	 */
	public static destroy() : void
	{
		PhongShading.#singleton.destroy();
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Shaders.PhongShading";
	}

	/**
	 * Make and return a state object that uses this shader.
	 * @returns {State} The state object.
	 */
	public static makeState = () : State =>
	{
		// Shortcut.
		const shader = PhongShading.instance;

		// Return the new state.
		return new State ( { shader } );
	}

	/**
	 * Get the geometry's arrays that the pipeline reads as vertex buffers:
	 * the points and normals, the colors if there are vertex colors, and the
	 * texture coordinates.
	 * @param {IPipelineOptions} options - The pipeline options.
	 * @returns {IVertexArrayName[]} The arrays.
	 */
	public getVertexArrays ( options: Readonly<IPipelineOptions> ) : IVertexArrayName[]
	{
		return ( ( true === options.vertexColors ) ? [ "points", "normals", "colors", "texCoords" ] : [ "points", "normals", "texCoords" ] );
	}
}
