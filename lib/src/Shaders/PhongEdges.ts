///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Shader class that renders with Phong shading and draws the triangle edges.
//
///////////////////////////////////////////////////////////////////////////////

import { WithEdges as BaseClass } from "./WithEdges";
import { State } from "../Scene";
import { makeSingleton } from "../Tools/Singleton";
import common from "./Edges.wgsl?raw";
import lighting from "./Lighting.wgsl?raw";
import code from "./PhongEdges.wgsl?raw";


///////////////////////////////////////////////////////////////////////////////
/**
 * Class that contains the shader code.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class PhongEdges extends BaseClass
{
	static readonly #singleton = makeSingleton ( () => new PhongEdges() );

	/**
	 * Construct the class.
	 * @class
	 */
	protected constructor()
	{
		super ( {
			code: ( lighting + common + code )
		} );
	}

	/**
	 * Get the singleton instance.
	 * @returns {PhongEdges} The singleton instance.
	 */
	public static get instance () : PhongEdges
	{
		return PhongEdges.#singleton.get();
	}

	/**
	 * Destroy the singleton instance.
	 */
	public static destroy() : void
	{
		PhongEdges.#singleton.destroy();
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Shaders.PhongEdges";
	}

	// Does the shader read the normal vectors? Phong shading reads the normal vectors.
	protected readonly usesNormals = true;

	/**
	 * Make and return a state object that uses this shader.
	 * @returns {State} The state object.
	 */
	public static makeState = () : State =>
	{
		// Shortcut.
		const shader = PhongEdges.instance;

		// Return the new state.
		return new State ( { shader } );
	}
}
