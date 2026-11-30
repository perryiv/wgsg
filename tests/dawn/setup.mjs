///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Make Dawn (the npm "webgpu" package) the WebGPU that the library sees, as
//	the browser's would be. This has to run before the library is loaded.
//
///////////////////////////////////////////////////////////////////////////////

import { create, globals } from "webgpu";

Object.assign ( globalThis, globals );
Object.defineProperty ( globalThis.navigator, "gpu", { value: create ( [ "backend=vulkan" ] ) } );


///////////////////////////////////////////////////////////////////////////////
//
//	Stand-ins for the parts of a web page that a viewer uses, which Node
//	doesn't have. They are only here, so the browser's test page never sees
//	them. The tests give a viewer a stand-in canvas and a texture to draw into
//	(see src/Helpers/Page.ts), and these do the rest.
//
///////////////////////////////////////////////////////////////////////////////

// Frames come from a timer. It doesn't keep Node running after the tests.
globalThis.requestAnimationFrame ??= ( callback ) =>
{
	const timer = setTimeout ( () => { callback ( performance.now() ); }, 16 );
	timer.unref();
	return timer;
};
globalThis.cancelAnimationFrame ??= ( timer ) =>
{
	clearTimeout ( timer );
};

// The page itself takes event listeners, like the viewer's keyboard ones.
if ( !globalThis.addEventListener )
{
	const page = new EventTarget();
	globalThis.addEventListener = page.addEventListener.bind ( page );
	globalThis.removeEventListener = page.removeEventListener.bind ( page );
	globalThis.dispatchEvent = page.dispatchEvent.bind ( page );
}

// Mouse, wheel, and key events, with the fields the viewer reads.
class MouseEventStandIn extends Event
{
	constructor ( type, init = {} )
	{
		super ( type, init );
		this.button = ( init.button ?? 0 );
		this.buttons = ( init.buttons ?? 0 );
		this.clientX = ( init.clientX ?? 0 );
		this.clientY = ( init.clientY ?? 0 );
		this.offsetX = this.clientX;
		this.offsetY = this.clientY;
		this.shiftKey = ( init.shiftKey ?? false );
		this.ctrlKey = ( init.ctrlKey ?? false );
		this.altKey = ( init.altKey ?? false );
		this.metaKey = ( init.metaKey ?? false );
	}
}
class WheelEventStandIn extends MouseEventStandIn
{
	constructor ( type, init = {} )
	{
		super ( type, init );
		this.deltaX = ( init.deltaX ?? 0 );
		this.deltaY = ( init.deltaY ?? 0 );
		this.deltaZ = ( init.deltaZ ?? 0 );
		this.deltaMode = ( init.deltaMode ?? 0 );
	}
}
class KeyboardEventStandIn extends Event
{
	constructor ( type, init = {} )
	{
		super ( type, init );
		this.code = ( init.code ?? "" );
		this.key = ( init.key ?? "" );
		this.repeat = ( init.repeat ?? false );
		this.shiftKey = ( init.shiftKey ?? false );
		this.ctrlKey = ( init.ctrlKey ?? false );
		this.altKey = ( init.altKey ?? false );
		this.metaKey = ( init.metaKey ?? false );
	}
}
globalThis.MouseEvent ??= MouseEventStandIn;
globalThis.WheelEvent ??= WheelEventStandIn;
globalThis.KeyboardEvent ??= KeyboardEventStandIn;
