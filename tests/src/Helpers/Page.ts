///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	For tests that need a web page, like the ones that make a canvas. The
//	browser's test page always has one. When the tests run in Node with Dawn,
//	there's none, so the tests that need a real one are skipped, and the ones
//	that only need a viewer get stand-ins.
//
///////////////////////////////////////////////////////////////////////////////

import { makeTexture } from "./Pixels";
import type { ISurfaceCanvas, ISurfaceConstructor } from "../../../lib/src/Viewers/Surface";


///////////////////////////////////////////////////////////////////////////////
/**
 * Skip the test when there's no web page. Called in a suite's first
 * "before" hook, it skips all the suite's tests.
 * @param {Mocha.Context} context - The test's or hook's "this".
 */
///////////////////////////////////////////////////////////////////////////////

export function needsPage ( context: Mocha.Context ) : void
{
	if ( "undefined" === typeof document )
	{
		context.skip();
	}
}


///////////////////////////////////////////////////////////////////////////////
//
//	A canvas without a page. It takes event listeners, and has a size, but no
//	WebGPU context, so the surface draws into a texture instead.
//
///////////////////////////////////////////////////////////////////////////////

class CanvasStandIn extends EventTarget implements ISurfaceCanvas
{
	public width = 300;
	public height = 150;

	public toBlob ( callback: BlobCallback ) : void
	{
		callback ( null );
	}
}


///////////////////////////////////////////////////////////////////////////////
//
//	Watches nothing. The tests set the size themselves, with resize().
//
///////////////////////////////////////////////////////////////////////////////

class ResizeObserverStandIn
{
	public observe () : void
	{
		// Nothing to do.
	}

	public disconnect () : void
	{
		// Nothing to do.
	}
}


///////////////////////////////////////////////////////////////////////////////
/**
 * Make the input for a surface or viewer. On a web page, it's a new canvas,
 * as it always was. Without one, it's a stand-in canvas, a texture to draw
 * into, and a resize observer that does nothing.
 * @returns {ISurfaceConstructor} The input.
 */
///////////////////////////////////////////////////////////////////////////////

export function makeSurfaceInput () : ISurfaceConstructor
{
	if ( "undefined" !== typeof document )
	{
		return { canvas: document.createElement ( "canvas" ) };
	}
	return {
		canvas: new CanvasStandIn(),
		texture: makeTexture ( 64 ),
		resizeObserver: ResizeObserverStandIn,
	};
}
