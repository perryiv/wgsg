///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	A surface to render on.
//
///////////////////////////////////////////////////////////////////////////////

import { Base as BaseClass } from "../Base/Base";
import { FrameTimes, type IFrameTimes } from "./FrameTimes";
import { FrameRecorder, type IFrameMeasurement, type IMeasureOptions } from "./FrameMeasurement";
import { replaceReference } from "../Base/References";
import { clampVec4 } from "../Math/Functions";
import { ViewFrustum } from "../Math/ViewFrustum";
import { makeRenderGraphInfo, resetRenderGraphInfo, Root } from "../Render";
import { Perspective, ProjectionBase as Projection } from "../Projections";
import { SolidColor } from "../Shaders";
import { Theme } from "./Theme";
import { vec4 } from "gl-matrix";
import {
	BUILD_TIME_LOG_LEVEL,
	Device,
	LogLevel,
} from "../Tools";
import { Color } from "../Math/Color";
import { IDENTITY_MATRIX } from "../Math/Constants";
import {
	type IStateApplyInput,
	Node,
	State,
} from "../Scene";
import {
	Cull as CullVisitor,
	Draw as DrawVisitor,
	Update as UpdateVisitor,
} from "../Visitors";
import type {
	IMatrix44,
	IRenderGraphInfo,
	ISize,
	IVector3,
	IVector4,
	IViewport
} from "../Types";


///////////////////////////////////////////////////////////////////////////////
//
//	Interfaces used below.
//
///////////////////////////////////////////////////////////////////////////////

/**
 * What a surface uses of its canvas. An HTML canvas has all of it. Without
 * a texture to draw into, it also has to give a WebGPU context, which an HTML
 * canvas does.
 */
export interface ISurfaceCanvas extends EventTarget
{
	width: number;
	height: number;
	toBlob: HTMLCanvasElement["toBlob"];
}

/**
 * What a surface uses to watch its canvas's size. It's given the canvas to
 * watch. The target is unknown here so that the browser's ResizeObserver,
 * which takes an element, fits.
 */
export interface ISurfaceResizeObserver
{
	observe ( target: unknown ) : void;
	disconnect () : void;
}
export type ISurfaceResizeObserverConstructor = new ( callback: ResizeObserverCallback ) => ISurfaceResizeObserver;

/**
 * The input for making a surface. Only the canvas is needed. The others are
 * optional, and when they're not given, or null, the surface draws into the
 * canvas and watches its size with the browser's ResizeObserver.
 * @property {ISurfaceCanvas} canvas - The canvas, usually an HTML canvas.
 * @property {GPUTexture | null} [texture] - A texture to draw into, instead
 * of the canvas. It needs RENDER_ATTACHMENT usage and the preferred format,
 * like the draw visitor's. It belongs to the device it was made with, so a
 * new device after one is lost can't draw into it.
 * @property {ISurfaceResizeObserverConstructor | null} [resizeObserver] -
 * The class that watches the canvas's size, instead of ResizeObserver.
 */
export interface ISurfaceConstructor
{
	canvas: ( ISurfaceCanvas | HTMLCanvasElement );
	texture?: ( GPUTexture | null );
	resizeObserver?: ( ISurfaceResizeObserverConstructor | null );
}

export interface ITimeoutHandles
{
	render: number;
}

export interface IFrameInfo
{
	count: number;
	start: number;
	end?: number;
}

interface IVisitors
{
	update: UpdateVisitor;
	cull: CullVisitor;
	draw: ( DrawVisitor | null );
}

interface IMeasurementInProgress
{
	frames: number;
	warmUp: number;
	maxTime: number;
	rendered: number;
	recorder: FrameRecorder;
	resolve: ( measurement: IFrameMeasurement ) => void;
}


///////////////////////////////////////////////////////////////////////////////
/**
 * A surface to render on.
 * @class
 */
///////////////////////////////////////////////////////////////////////////////

export class Surface extends BaseClass
{
	#canvas: ( ISurfaceCanvas | null ) = null;
	#texture: ( GPUTexture | null ) = null;
	#context: ( GPUCanvasContext | null ) = null;
	#observer: ( ISurfaceResizeObserver | null ) = null;
	#viewport: IViewport = { x: 0, y: 0, width: 0, height: 0 };
	#scene: ( Node | null ) = null;
	#projection: ( Projection | null ) = new Perspective();
	#handles: ITimeoutHandles = { render: 0 };
	#frame: IFrameInfo = { count: 0, start: 0 };
	#visitors: ( IVisitors | null ) = null;
	#root: Root = new Root();
	#defaultState: ( State | null ) = null;
	#clearColor: IVector4 = [ ...Color.transparent ];
	#info: IRenderGraphInfo = makeRenderGraphInfo();
	#flags = 0;
	#frameTimes = new FrameTimes();
	#renderContinuously = false;
	#frustumCulling = true;
	#theme: Theme = new Theme();
	#keepPerformanceInfo = true;
	#device = 0; // The id of the device the context and draw visitor use.
	#onDeviceRecovered = () =>
	{
		this.requestRender();
	};
	#measurement: ( IMeasurementInProgress | null ) = null;
	#recorder: ( FrameRecorder | null ) = null;

	/**
	 * Construct the class.
	 * @class
	 * @param {ISurfaceConstructor} input - The constructor input object.
	 */
	constructor ( { canvas, texture, resizeObserver } : ISurfaceConstructor )
	{
		// Call this first.
		super();

		// This should be valid.
		if ( !canvas )
		{
			throw new Error ( "Invalid canvas when constructing a surface" );
		}

		// Shortcuts.
		const { width, height } = canvas;
		const root = this.#root;

		// Set the default state's properties.
		const state = new State();
		state.name = `Default state for ${this.type} ${this.id}`;
		state.shader = SolidColor.instance;
		state.apply = this.defaultApplyFunction.bind ( this );
		state.reset = this.defaultResetFunction.bind ( this );

		// Now we can make the visitors.
		const update = new UpdateVisitor();
		const cull = new CullVisitor ( { root, defaultState: state } );
		cull.renderGraphInfo = this.renderGraphInfo;

		// Observe changes to the canvas size.
		// https://webgpufundamentals.org/webgpu/lessons/webgpu-fundamentals.html#a-resizing
		const Observer: ISurfaceResizeObserverConstructor = ( resizeObserver ?? ResizeObserver );
		const observer = new Observer ( this.resizeHandler.bind ( this ) );
		observer.observe ( canvas );

		// Set our members.
		this.#canvas = canvas;
		this.#texture = ( texture ?? null );
		this.#observer = observer;
		this.#viewport = { x: 0, y: 0, width, height };
		this.#defaultState = state;
		this.#visitors = { update, cull, draw: null };

		// This will make the context and draw visitor.
		this.handleNewDevice();

		// Draw again when there is a new device after the old one was lost.
		Device.addRecoveredCallback ( this.#onDeviceRecovered );
	}

	/**
	 * Return the class name.
	 * @returns {string} The class name.
	 */
	public override getClassName() : string
	{
		return "Viewers.Surface";
	}

	/**
	 * Destroy the surface.
	 */
	public override destroy() : void
	{
		// Stop any scheduled rendering, and after a lost device.
		this.cancelRender();
		Device.removeRecoveredCallback ( this.#onDeviceRecovered );

		// Finish a measurement with the frames it has.
		const measurement = this.#measurement;
		this.#measurement = null;
		measurement?.resolve ( measurement.recorder.getMeasurement ( measurement.warmUp ) );

		// Disconnect the resize observer.
		const observer = this.#observer;
		if ( observer )
		{
			observer.disconnect();
		}

		// Help the garbage collection by seting these to initial or null values.
		this.#canvas = null;
		this.#texture = null;
		this.#context = null;
		this.#observer = null;
		this.#viewport = { x: 0, y: 0, width: 0, height: 0 };
		this.scene = null; // Use the setter so the scene is released.
		this.#projection = null;
		this.#handles = { render: 0 };
		this.#visitors = null;
		this.#root.clear();
		this.#defaultState = null;

		// Call this last.
		super.destroy();
	}

	/**
	 * Has the surface been destroyed?
	 * @returns {boolean} True if the surface has been destroyed, false otherwise.
	 */
	public isDestroyed() : boolean
	{
		return ( null === this.#defaultState );
	}

	/**
	 * Handle when there is a new device.
	 */
	public handleNewDevice () : void
	{
		// There should be a valid device.
		if ( false === Device.valid )
		{
			throw new Error ( "There is no new device" );
		}

		// Draw into the texture, if we were given one.
		const texture = this.#texture;
		let context: ( GPUCanvasContext | null ) = null;
		let draw: DrawVisitor;
		if ( texture )
		{
			draw = new DrawVisitor ( { texture } );
		}
		else
		{
			// Get the context from the canvas using the new device.
			const canvas = this.canvas;
			if ( !( "getContext" in canvas ) )
			{
				throw new Error ( "A surface's canvas needs a WebGPU context, or the surface needs a texture to draw into" );
			}
			context = Device.instance.getConfiguredContext ( canvas as HTMLCanvasElement );

			// This should be valid when we get to here.
			if ( !context )
			{
				throw new Error ( "Failed to get rendering context for canvas when constructing a surface" );
			}

			// Make the draw visitor.
			draw = new DrawVisitor ( { context } );
		}
		draw.renderGraphInfo = this.renderGraphInfo;
		draw.keepPerformanceInfo = this.#keepPerformanceInfo;

		// Shortcut.
		const visitors = this.#visitors;

		// This should not happen.
		if ( !visitors )
		{
			throw new Error ( "Invalid visitors object in surface class" );
		}

		// Set our members.
		this.#context = context;
		this.#device = Device.instance.id;
		visitors.draw = draw;
	}

	/**
	 * Default state apply function.
	 * @param {IStateApplyInput} input - The input object.
	 * @returns {void}
	 */
	protected defaultApplyFunction ( { state }: IStateApplyInput ) : void
	{
		console.log ( `In default state apply function for ${this.type} ${this.id} with state '${state.name}'` );
	}

	/**
	 * Default state reset function.
	 * @param {IStateApplyInput} input - The input object.
	 * @returns {void}
	 */
	protected defaultResetFunction ( { state }: IStateApplyInput ) : void
	{
		console.log ( `In default state reset function for ${this.type} ${this.id} with state '${state.name}'` );
	}

	/**
	 * Resize the surface.
	 * @param {number} width - The new width.
	 * @param {number} height - The new height.
	 */
	public resize ( width: number, height: number ) : void
	{
		// Ignore when one or both are zero.
		if ( ( width <= 0 ) || ( height <= 0 ) )
		{
			return;
		}

		// Needed below. There's no device for a moment after one is lost, so
		// use the limit every device has.
		const maxDimension = ( Device.valid ?
			Device.instance.device.limits.maxTextureDimension2D : 8192 );

		// Make sure it's within the device's range.
		width  = Math.max ( 1, Math.min ( width,  maxDimension ) );
		height = Math.max ( 1, Math.min ( height, maxDimension ) );

		// console.log ( `New surface size: ${width}, ${height}` );

		// Set the canvas size.
		const canvas = this.canvas;
		canvas.width  = width;
		canvas.height = height;

		// Set this surface's size, which sets our viewport.
		this.size = { width, height };

		// Set the projection's viewport.
		this.projection.viewport = { ...this.viewport };
	}

	/**
	 * Get the flags.
	 * @returns {number} The flags.
	 */
	public get flags () : number
	{
		return this.#flags;
	}

	/**
	 * Set the flags.
	 * @param {number} flags - The flags.
	 */
	public set flags ( flags: number )
	{
		this.#flags = flags;
	}

	/**
	 * Handle resize events.
	 * @param {ResizeObserverEntry[]} items - The resize observer entries.
	 */
	protected resizeHandler ( items: ResizeObserverEntry[] ) : void
	{
		// There can be only one.
		const item = items[0];

		// Get the new width and height.
		const { inlineSize: width, blockSize: height } = item.contentBoxSize[0];

		// Resize the surface.
		this.resize ( width, height );

		// Request a render in the near future.
		this.requestRender();
	}

	/*
	 * Get the numbers of the various objects in the render graph.
	 */
	public get renderGraphInfo () : IRenderGraphInfo
	{
		return this.#info;
	}

	/**
	 * Get the clear color.
	 * @returns {IVector4} The clear color.
	 */
	public get clearColor () : IVector4
	{
		return [ ...this.#clearColor ];
	}

	/**
	 * Set the clear color. It's sRGB, like a color picked in a paint program
	 * or written in CSS, so the background is drawn as it's given.
	 * @param {IVector4} color - The clear color to use.
	 */
	public set clearColor ( color: ( Readonly<IVector3> | Readonly<IVector4> ) )
	{
		// Make a copy because we may change it.
		let c: ( IVector3 | IVector4 ) = [ ...color ];

		// If there is no alpha then add one.
		if ( 3 === c.length )
		{
			c = ( [ c[0], c[1], c[2], 1.0 ] as IVector4 ); // Add an alpha.
		}

		// When we get to here this should be true.
		if ( 4 !== c.length )
		{
			throw new Error ( `Invalid color array length: ${( c as IVector4 ).length}, expected 3 or 4` );
		}

		// Clamp the color values to [0, 1].
		clampVec4 ( c, 0.0, 1.0 );

		// Now copy the values to our member.
		vec4.copy ( this.#clearColor, c );
	}

	/**
	 * Get the default state or throw an exception.
	 * @returns {State} The default state.
	 */
	public get defaultState () : State
	{
		const state = this.#defaultState;
		if ( !state )
		{
			throw new Error ( "Invalid default state" );
		}
		return state;
	}

	/**
	 * Set the default state.
	 * @param {State} state - The default state.
	 */
	public set defaultState ( state: State )
	{
		this.#defaultState = state;
	}

	/**
	 * Get the scene.
	 * @returns {string | null} The scene that gets rendered on the surface.
	 */
	public get scene () : ( Node | null )
	{
		return this.#scene;
	}

	/**
	 * Set the scene.
	 * @param {Node | null} scene - The scene that gets rendered on the surface.
	 */
	public set scene ( scene: ( Node | null ) )
	{
		// The surface uses the scene, so count it. Releasing the old scene
		// releases its GPU buffers if nothing else uses them.
		replaceReference ( true, this.#scene, scene );
		this.#scene = scene;
	}

	/**
	 * Get the update visitor.
	 * @returns {UpdateVisitor} The update visitor.
	 */
	public get updateVisitor () : UpdateVisitor
	{
		// Shortcut.
		const uv = this.#visitors?.update;

		// Make sure the update visitor is valid.
		if ( !uv )
		{
			throw new Error ( "Accessing invalid update visitor in surface class" );
		}

		// Return the update visitor.
		return uv;
	}

	/**
	 * Set the update visitor.
	 * @param {UpdateVisitor} uv - The update visitor.
	 */
	public set updateVisitor ( uv: UpdateVisitor )
	{
		// By the time we get to here this should be valid.
		if ( !this.#visitors )
		{
			throw new Error ( "Invalid visitors in surface class" );
		}

		// Make sure the visitor is valid.
		if ( !uv )
		{
			throw new Error ( "Invalid update visitor in surface class" );
		}

		// Make sure the visitor is an UpdateVisitor.
		if ( !( uv instanceof UpdateVisitor ) )
		{
			throw new Error ( "Trying to set surface update visitor with object of wrong type" );
		}

		// Set our member.
		this.#visitors.update = uv;
	}

	/**
	 * Get the cull visitor.
	 * @returns {CullVisitor} The cull visitor.
	 */
	public get cullVisitor () : CullVisitor
	{
		// Shortcut.
		const cv = this.#visitors?.cull;

		// Make sure the cull visitor is valid.
		if ( !cv )
		{
			throw new Error ( "Accessing invalid cull visitor in surface class" );
		}

		// Return the cull visitor.
		return cv;
	}

	/**
	 * Set the cull visitor.
	 * @param {CullVisitor} cv - The cull visitor.
	 */
	public set cullVisitor ( cv: CullVisitor )
	{
		// By the time we get to here this should be valid.
		if ( !this.#visitors )
		{
			throw new Error ( "Invalid visitors in surface class" );
		}

		// Make sure the visitor is valid.
		if ( !cv )
		{
			throw new Error ( "Invalid cull visitor in surface class" );
		}

		// Make sure the visitor is a CullVisitor.
		if ( !( cv instanceof CullVisitor ) )
		{
			throw new Error ( "Trying to set surface cull visitor with object of wrong type" );
		}

		// Set our member.
		this.#visitors.cull = cv;
	}

	/**
	 * Get the draw visitor.
	 * @returns {DrawVisitor} The draw visitor.
	 */
	public get drawVisitor () : DrawVisitor
	{
		// Shortcut.
		const dv = this.#visitors?.draw;

		// Make sure the draw visitor is valid.
		if ( !dv )
		{
			throw new Error ( "Accessing invalid draw visitor in surface class" );
		}

		// Return the draw visitor.
		return dv;
	}

	/**
	 * Set the draw visitor.
	 * @param {DrawVisitor} dv - The draw visitor.
	 */
	public set drawVisitor ( dv: DrawVisitor )
	{
		// By the time we get to here this should be valid.
		if ( !this.#visitors )
		{
			throw new Error ( "Invalid visitors in surface class" );
		}

		// Make sure the visitor is valid.
		if ( !dv )
		{
			throw new Error ( "Invalid draw visitor in surface class" );
		}

		// Make sure the visitor is a DrawVisitor.
		if ( !( dv instanceof DrawVisitor ) )
		{
			throw new Error ( "Trying to set surface draw visitor with object of wrong type" );
		}

		// Set our member.
		this.#visitors.draw = dv;
	}

	/**
	 * Get the projection.
	 * @returns {Projection} The projection object.
	 */
	public get projection () : Projection
	{
		const projection = this.#projection;
		if ( !projection )
		{
			throw new Error ( `Invalid projection in ${this.type} ${this.id}` );
		}
		return projection;
	}

	/**
	 * Set the projection.
	 * @param {Projection | null} projection - The projection object, or null.
	 * Setting to null will restore the default projection.
	 */
	public set projection ( projection: ( Projection | null ) )
	{
		// Make a new projection if we have to.
		if ( !projection )
		{
			const pp = new Perspective();
			pp.aspect = ( this.width / this.height );
			projection = pp;
		}

		// Set our member.
		this.#projection = projection;
	}

	/**
	 * Get the projection matrix.
	 * @returns {IMatrix44} The projection matrix.
	 */
	public get projMatrix () : Readonly<IMatrix44>
	{
		return this.projection.matrix;
	}

	/**
	 * Get the view matrix.
	 * @returns {IMatrix44} The view matrix.
	 */
	public get viewMatrix () : Readonly<IMatrix44>
	{
		return [ ...IDENTITY_MATRIX ];
	}

	/**
	 * Get the canvas.
	 * @returns {ISurfaceCanvas} The canvas, usually an HTML canvas.
	 */
	public get canvas () : ISurfaceCanvas
	{
		// Get a shortcut to the canvas.
		const canvas = this.#canvas;

		// Given how we construct the class, this is probably unnecessary.
		if ( !canvas )
		{
			throw new Error ( "Invalid canvas element in surface class" );
		}

		// Return the canvas.
		return canvas;
	}

	/**
	 * Get the rendering context. There is none when the surface draws into a
	 * texture.
	 * @returns {GPUCanvasContext} The rendering context.
	 */
	public get context() : GPUCanvasContext
	{
		// Get a shortcut to the canvas.
		const context = this.#context;

		// Make sure it is valid.
		if ( !context )
		{
			throw new Error ( "Invalid rendering context in surface class" );
		}

		// Return the context.
		return context;
	}

	/**
	 * Get the surface size.
	 * @returns {ISize} The size of the surface.
	 */
	public get size() : ISize
	{
		const { width, height } = this.#viewport;
		return { width, height };
	}

	/**
	 * Set the surface size.
	 * @param {ISize} size - The new size of the surface.
	 */
	public set size ( size: Readonly<ISize> )
	{
		const { x, y } = this.#viewport;
		const { width, height } = size;
		this.viewport = { x, y, width, height };
	}

	/**
	 * Get the surface width.
	 * @returns {number} The width of the surface.
	 */
	public get width() : number
	{
		return this.#viewport.width;
	}

	/**
	 * Set the surface width.
	 * @param {number} width - The width of the surface.
	 */
	public set width ( width: Readonly<number> )
	{
		const { x, y, height } = this.#viewport;
		this.viewport = { x, y, width, height };
	}

	/**
	 * Get the surface height.
	 * @returns {number} The height of the surface.
	 */
	public get height() : number
	{
		return this.#viewport.height;
	}

	/**
	 * Set the surface height.
	 * @param {number} height - The height of the surface.
	 */
	public set height ( height: Readonly<number> )
	{
		const { x, y, width } = this.#viewport;
		this.viewport = { x, y, width, height };
	}

	/**
	 * Get the surface viewport.
	 * @returns {IViewport} The viewport of the surface.
	 */
	public get viewport() : Readonly<IViewport>
	{
		return this.#viewport;
	}

	/**
	 * Set the surface viewport.
	 * @param {IViewport} viewport - The new viewport of the surface.
	 */
	public set viewport ( viewport: Readonly<IViewport> )
	{
		// Get the properties.
		const { x, y, width, height } = viewport;

		// Check for errors.
		if ( width < 0 )
		{
			throw new Error ( "Viewport width must be >= zero." );
		}
		if ( height < 0 )
		{
			throw new Error ( "Viewport height must be >= zero." );
		}
		if ( x < 0 )
		{
			throw new Error ( "Viewport x must be >= zero." );
		}
		if ( y < 0 )
		{
			throw new Error ( "Viewport y must be >= zero." );
		}

		// Set our member from a copy.
		this.#viewport = { x, y, width, height };
	}

	/**
	 * Update the scene if its dirty, and then fit the projection's near and
	 * far distances to its bounds. This gets called when the scene is
	 * rendered. It's public so that it can be called at other times, too.
	 */
	public update ()
	{
		// Handle no scene.
		const scene = this.#scene;
		if ( !scene )
		{
			return;
		}

		// Update everything in the scene first, so the bounds are the ones
		// this frame draws.
		this.updateScene ( scene );

		// Now update the near and far distances of the projection.
		this.projection.updateNearFar ( scene.bounds );
	}

	/**
	 * Update the scene. It's called before the near and far distances are
	 * fit to the scene's bounds. Overload to update more, and call this.
	 * @param {Node} scene - The scene.
	 */
	protected updateScene ( scene: Node ) : void
	{
		// The update visitor does several things before and after visiting the
		// scene so call its function to handle that.
		this.updateVisitor.update ( scene );
	}

	/**
	 * Cull the scene using the view frustum, generating the render-graph.
	 * This gets called when the scene is rendered so it's not necessary
	 * to explicitly call it. However, its public for unexpected use cases.
	 * Use with caution.
	 */
	public cull ()
	{
		// Handle no scene.
		const scene = this.#scene;
		if ( !scene )
		{
			return;
		}

		// Shortcuts.
		const cv = this.cullVisitor;

		// Make sure the visitor has our render graph and default state.
		// Note: It probably already does.
		cv.root = this.#root;
		cv.defaultState = this.defaultState;
		cv.projMatrix = [ ...this.projection.matrix ];

		// Skip what's out of view, unless that's turned off.
		cv.frustum = ( this.#frustumCulling ? new ViewFrustum ( cv.projMatrix ) : null );

		// Make sure it uses our theme.
		cv.theme = this.#theme;

		// Tell the visitor that it should return to its initial state.
		// This will clear the layers.
		cv.reset();

		// Have the scene accept the visitor.
		scene.accept ( cv );
	}

	/**
	 * Draw the render-graph, generating pixels that paint the canvas.
	 * This gets called when the scene is rendered so it's not necessary
	 * to explicitly call it. However, its public for unexpected use cases.
	 * Use with caution.
	 */
	public draw ()
	{
		// console.log ( "Drawing render-graph" );

		// Handle no render graph.
		const root = this.#root;
		if ( !root )
		{
			return;
		}

		// If there's a new device since the last frame, because the old one was
		// lost, use it for the context and the draw visitor.
		if ( Device.valid && ( this.#device !== Device.instance.id ) )
		{
			this.handleNewDevice();
		}

		// Shortcuts.
		const dv = this.drawVisitor;

		// Set the visitor's properties.
		dv.clearColor = this.clearColor;

		// Tell the visitor that it should return to its initial state.
		dv.reset();

		// Time the GPU. The time arrives later, so remember which frame it's
		// for, and the measurement it's in, if any.
		const { start } = this.#frame;
		const recorder = this.#recorder;
		dv.onGpuTime = ( time, method ) =>
		{
			this.#frameTimes.addGpu ( start, time, method );
			recorder?.addGpu ( time, method );
		};

		// Draw the render graph.
		dv.draw ( root, this.#frame.count );
	}

	/**
	 * Get an image of the canvas, as a PNG file. The canvas only keeps
	 * its image until the browser shows it, so this renders a frame and asks
	 * for the image right away. Only what the canvas draws is in it: where
	 * the clear color is transparent, which it is by default, so is the
	 * image, and whatever is behind the canvas on the page is not. It's the
	 * size of the canvas.
	 * @returns {Promise<Blob>} The PNG image.
	 */
	public getImage () : Promise < Blob >
	{
		if ( true === this.isDestroyed() )
		{
			return Promise.reject ( new Error ( "Cannot get an image after the surface is destroyed" ) );
		}

		// Render, and get the image before this task ends.
		this.render();
		return new Promise ( ( resolve, reject ) =>
		{
			this.canvas.toBlob ( ( blob ) =>
			{
				if ( blob )
				{
					resolve ( blob );
				}
				else
				{
					reject ( new Error ( "The canvas gave no image" ) );
				}
			}, "image/png" );
		} );
	}

	/**
	 * Get the frame information.
	 * @returns {IFrameInfo} The frame information.
	 */
	public get frame () : IFrameInfo
	{
		return { ...this.#frame };
	}

	/**
	 * Get the summary of the times of the recent frames.
	 * @returns {IFrameTimes} The summary.
	 */
	public get frameTimes () : IFrameTimes
	{
		return this.#frameTimes.summary;
	}

	/**
	 * See if the nodes out of view are skipped when making the render graph.
	 * @returns {boolean} True if they are skipped.
	 */
	public get frustumCulling () : boolean
	{
		return this.#frustumCulling;
	}

	/**
	 * Set whether the nodes out of view are skipped when making the render
	 * graph. It's on by default. Turning it off is for comparing and
	 * debugging. Request a render to see the change.
	 * @param {boolean} state - True to skip them.
	 */
	public set frustumCulling ( state: boolean )
	{
		this.#frustumCulling = state;
	}

	/**
	 * Get the theme.
	 * @returns {Theme} The theme.
	 */
	public get theme () : Theme
	{
		return this.#theme;
	}

	/**
	 * Set the theme.
	 * @param {Theme | null} theme - The theme, or null for one that uses
	 * each node's own state.
	 */
	public set theme ( theme: ( Theme | null ) )
	{
		this.#theme = ( theme ?? new Theme() );
	}

	/**
	 * See if the draw calls, and the triangles, lines, and points they draw,
	 * are counted in the render graph info.
	 * @returns {boolean} True if they are counted.
	 */
	public get keepPerformanceInfo () : boolean
	{
		return this.#keepPerformanceInfo;
	}

	/**
	 * Set whether the draw calls, and the triangles, lines, and points they
	 * draw, are counted in the render graph info. It's on by default. When
	 * it's off, those counts are zero.
	 * @param {boolean} state - True to count them.
	 */
	public set keepPerformanceInfo ( state: boolean )
	{
		this.#keepPerformanceInfo = state;
		const draw = this.#visitors?.draw;
		if ( draw )
		{
			draw.keepPerformanceInfo = state;
		}
	}

	/**
	 * See if we render again as soon as each frame is done.
	 * @returns {boolean} True if we render continuously.
	 */
	public getRenderContinuously () : boolean
	{
		return this.#renderContinuously;
	}

	/**
	 * Set whether we render again as soon as each frame is done. This is for
	 * measuring the frame rate, and for animations.
	 * @param {boolean} state - True to render continuously.
	 */
	public setRenderContinuously ( state: boolean ) : void
	{
		this.#renderContinuously = state;
		if ( state )
		{
			this.requestRender();
		}
	}

	/**
	 * Measure the times of some frames. It renders the frames one after
	 * another, the same as rendering continuously, and then stops. The first
	 * frames are rendered without being measured, because they make pipelines
	 * and buffers.
	 * @param {IMeasureOptions} [options] - What to measure.
	 * @returns {Promise<IFrameMeasurement>} The measurement, after the last
	 * frame's GPU time arrives.
	 */
	public measure ( options?: Readonly<IMeasureOptions> ) : Promise < IFrameMeasurement >
	{
		const frames = ( options?.frames ?? 300 );
		const warmUp = ( options?.warmUp ?? 10 );
		const maxTime = ( options?.maxTime ?? 10000 );

		if ( !Number.isInteger ( frames ) || ( frames < 1 ) )
		{
			throw new Error ( `The number of frames to measure must be an integer >= 1, not ${frames}` );
		}
		if ( !Number.isInteger ( warmUp ) || ( warmUp < 0 ) )
		{
			throw new Error ( `The number of warm-up frames must be an integer >= 0, not ${warmUp}` );
		}
		if ( !( maxTime > 0 ) )
		{
			throw new Error ( `The longest time to measure must be > 0, not ${maxTime}` );
		}
		if ( this.isDestroyed() )
		{
			throw new Error ( "Cannot measure a surface that is destroyed" );
		}
		if ( this.#measurement )
		{
			throw new Error ( "Already measuring" );
		}

		return new Promise < IFrameMeasurement > ( ( resolve ) =>
		{
			this.#measurement = {
				frames, warmUp, maxTime, resolve,
				rendered: 0,
				recorder: new FrameRecorder(),
			};
			this.requestRender();
		} );
	}

	/**
	 * See if we are measuring frames.
	 * @returns {boolean} True if we are measuring.
	 */
	public get measuring () : boolean
	{
		return ( null !== this.#measurement );
	}

	/**
	 * Finish a measurement when the GPU times of its frames arrive, or after
	 * a second if some never do.
	 * @param {IMeasurementInProgress} measurement - The measurement.
	 */
	protected async finishMeasurement ( measurement: IMeasurementInProgress ) : Promise < void >
	{
		const { recorder, warmUp, resolve } = measurement;
		const giveUp = ( performance.now() + 1000 );
		while ( ( recorder.gpuTimes < recorder.frames ) && ( performance.now() < giveUp ) )
		{
			await new Promise ( ( done ) => { setTimeout ( done, 10 ); } );
		}
		resolve ( recorder.getMeasurement ( warmUp ) );
	}

	/**
	 * Cancel any pending render.
	 */
	public cancelRender ()
	{
		const handle = this.#handles.render;
		this.#handles.render = 0;

		if ( handle > 0 )
		{
			globalThis.cancelAnimationFrame ( handle );
		}
	}

	/**
	 * Request a render in the near future.
	 */
	public requestRender ()
	{
		// Cancel any pending renders that we might have.
		this.cancelRender();

		// We're done if we've been destroyed.
		if ( true === this.isDestroyed() )
		{
			return;
		}

		// Schedule another one.
		const handle = globalThis.requestAnimationFrame ( () =>
		{
			this.render();
		} );

		// Set our member.
		this.#handles.render = handle;
	}

	/**
	 * Render immediately.
	 */
	protected render ()
	{
		// Do nothing if we've been destroyed.
		if ( true === this.isDestroyed() )
		{
			return;
		}

		// Initialize the frame information.
		this.#frame = {
			start: performance.now(),
			count: ( this.#frame.count + 1 )
		};

		// Start the counts over for this frame.
		resetRenderGraphInfo ( this.#info );

		// Record this frame if we're measuring and done warming up.
		const measurement = this.#measurement;
		if ( measurement )
		{
			++measurement.rendered;
		}
		this.#recorder = ( ( measurement && ( measurement.rendered > measurement.warmUp ) ) ?
			measurement.recorder : null );

		// Update the scene.
		const start = this.#frame.start;
		this.update();
		const updated = performance.now();

		// Cull the scene and make the render-graph.
		this.cull();
		const culled = performance.now();

		// Draw the render-graph.
		this.draw();

		// Finish the frame.
		const end = performance.now();
		this.#frame.end = end;
		this.#frameTimes.addFrame ( {
			start,
			update: ( updated - start ),
			cull: ( culled - updated ),
			draw: ( end - culled ),
		} );

		// Finish the measurement when it has enough frames, or took too long.
		const recorder = this.#recorder;
		this.#recorder = null;
		if ( measurement && recorder )
		{
			recorder.addFrame ( {
				start,
				update: ( updated - start ),
				cull: ( culled - updated ),
				draw: ( end - culled ),
			} );
			if ( ( recorder.frames >= measurement.frames ) || ( recorder.duration >= measurement.maxTime ) )
			{
				this.#measurement = null;
				void this.finishMeasurement ( measurement );
			}
		}

		// Ask for the next frame if we're rendering continuously or measuring.
		if ( this.#renderContinuously || this.#measurement )
		{
			this.requestRender();
		}

		// Performance info.
		if ( BUILD_TIME_LOG_LEVEL >= LogLevel.DEBUG )
		{
			const name = `${this.type} ${this.id}`;
			const rgi = this.cullVisitor.renderGraphInfo;
			const info = [
				{ layers: rgi.numLayers },
				{ bins: rgi.numBins },
				{ pipelines: rgi.numPipelines },
				{ projections: rgi.numProjMatrixGroups },
				{ matrices: rgi.numMatrices },
				{ states: rgi.numStateGroups },
				{ shapes: rgi.numShapes },
				{ culled: rgi.numCulled },
				{ drawCalls: rgi.numDrawCalls },
				{ triangles: rgi.numTriangles },
				{ lines: rgi.numLines },
				{ points: rgi.numPoints }
			];
			let message = `${name} rendering frame ${this.#frame.count}`;
			message += ` in ${( this.#frame.end - this.#frame.start ).toFixed ( 4 )} ms`;
			console.log ( message, info );
		}
	}
}
