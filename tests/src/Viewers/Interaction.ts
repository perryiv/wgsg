///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Test how the viewer handles the mouse and the keyboard: which events it
//	sends, to whom, in what order, with what input state, and what the
//	navigator does with them.
//
///////////////////////////////////////////////////////////////////////////////

import { BaseHandler } from "../../../lib/src/Events/Handlers/BaseHandler";
import { Device } from "../../../lib/src/Tools/Device";
import { expect } from "chai";
import { makeSurfaceInput } from "../Helpers/Page";
import { Grid } from "../../../lib/src/Decorators";
import { IDENTITY_MATRIX } from "../../../lib/src/Math/Constants";
import { intersectLineSphere, Sphere } from "../../../lib/src/Math";
import { SphereNode } from "../../../lib/src/Scene/Nodes";
import { Trackball } from "../../../lib/src/Navigators/Trackball";
import { mat4, vec3 } from "gl-matrix";
import { Viewer } from "../../../lib/src/Viewers/Viewer";
import type {
	IEvent,
	IEventType,
	IMatrix44,
	IMouseDistanceEvent,
	IRotationMode,
	ITrackballState,
	IVector2,
	IVector3,
} from "../../../lib/src/Types";


///////////////////////////////////////////////////////////////////////////////
//
//	Helpers.
//
///////////////////////////////////////////////////////////////////////////////

const SIZE = 200;

const ALL_TYPES: IEventType[] = [
	"mouse_down", "mouse_up", "mouse_move", "mouse_drag", "mouse_distance",
	"mouse_wheel", "mouse_in", "mouse_out", "key_down", "key_up",
	"pre_render", "post_render",
];

/**
 * What a listener or handler was given: the event, and its type when it was
 * given, because an event object can change after that.
 */
interface IReceived
{
	type: IEventType;
	event: IEvent;
}

/**
 * An event handler that remembers the events, and says it handled them or
 * not, as it's told.
 */
class RecordingHandler extends BaseHandler
{
	public received: IReceived[] = [];
	public handled = false;

	constructor()
	{
		super();
	}

	public override getClassName() : string
	{
		return "Tests.RecordingHandler";
	}

	public override handleEvent ( event: IEvent ) : boolean
	{
		this.received.push ( { type: event.type, event } );
		return this.handled;
	}
}

/**
 * Make a viewer with a model, viewed from the front.
 * @param {object} [input] - Which listeners not to add to the page.
 * @param {boolean} [input.noMouseEvents] - True for no mouse listeners.
 * @param {boolean} [input.noKeyboardEvents] - True for no keyboard listeners.
 * @returns {Viewer} The viewer.
 */
const makeViewer = ( input?: { noMouseEvents?: boolean, noKeyboardEvents?: boolean } ) : Viewer =>
{
	const viewer = new Viewer ( { ...makeSurfaceInput(), ...input } );
	viewer.resize ( SIZE, SIZE );
	viewer.modelScene = new SphereNode ( { center: [ 0, 0, 0 ], radius: 1 } );
	viewer.viewAll ( { animate: false } );
	return viewer;
};

/**
 * Listen for every type of event, and remember them in order.
 * @param {Viewer} viewer - The viewer.
 * @returns {IReceived[]} The events, as they arrive.
 */
const listenToAll = ( viewer: Viewer ) : IReceived[] =>
{
	const received: IReceived[] = [];
	for ( const type of ALL_TYPES )
	{
		viewer.clientListeners.add ( type, ( event: IEvent ) =>
		{
			received.push ( { type: event.type, event } );
		} );
	}
	return received;
};

/**
 * Make a mouse event at a point in the canvas. Events made in code have no
 * real offset, so it's given here.
 * @param {string} type - The DOM event type.
 * @param {object} input - The input.
 * @param {number} input.x - The offset from the canvas's left edge.
 * @param {number} input.y - The offset from the canvas's top edge.
 * @param {number} [input.button] - The button that changed, for down and up.
 * @param {number} [input.buttons] - The buttons that are down, as bits.
 * @param {number[]} [input.client] - The point in the window, if it's not
 * the same as the offset, like when the canvas isn't at the window's corner.
 * @param {number} [input.time] - When it happened, in milliseconds. The
 * default is now.
 * @returns {MouseEvent} The event.
 */
const mouse = ( type: string, input: { x: number, y: number, button?: number, buttons?: number, client?: [ number, number ], time?: number } ) : MouseEvent =>
{
	const { x, y, button = 0, buttons = 0, client = [ x, y ], time } = input;
	const [ clientX, clientY ] = client;
	const event = new MouseEvent ( type, { button, buttons, clientX, clientY, cancelable: true } );
	Object.defineProperty ( event, "offsetX", { value: x } );
	Object.defineProperty ( event, "offsetY", { value: y } );
	if ( undefined !== time )
	{
		Object.defineProperty ( event, "timeStamp", { value: time } );
	}
	return event;
};

/**
 * Make a key event.
 * @param {string} type - The DOM event type.
 * @param {string} code - The key's code, like "KeyA".
 * @param {boolean} [repeat] - True if the key is being held down.
 * @returns {KeyboardEvent} The event.
 */
const key = ( type: string, code: string, repeat = false ) : KeyboardEvent =>
{
	return new KeyboardEvent ( type, { code, repeat, cancelable: true } );
};

/**
 * Press the left button, drag it right, and let it go.
 * @param {Viewer} viewer - The viewer.
 * @param {number} [button] - The button.
 */
const drag = ( viewer: Viewer, button = 0 ) : void =>
{
	const buttons = ( 1 << ( ( 2 === button ) ? 1 : button ) );
	viewer.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, button, buttons } ) );
	viewer.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons } ) );
	viewer.mouseUp ( mouse ( "mouseup", { x: 110, y: 100, button } ) );
};

/**
 * Get the types.
 * @param {IReceived[]} received - What was received.
 * @returns {IEventType[]} The type of each, when it was received.
 */
const typesOf = ( received: IReceived[] ) : IEventType[] =>
{
	return received.map ( ( item ) => item.type );
};

/**
 * Copy the view matrix.
 * @param {Viewer} viewer - The viewer.
 * @returns {IMatrix44} The copy.
 */
const viewMatrixOf = ( viewer: Viewer ) : IMatrix44 =>
{
	return [ ...viewer.viewMatrix ] as IMatrix44;
};


///////////////////////////////////////////////////////////////////////////////
//
//	Test the code.
//
///////////////////////////////////////////////////////////////////////////////

export function test ()
{
	describe ( "Viewer interaction", function ()
	{
		this.beforeAll ( async function ()
		{
			if ( !Device.valid )
			{
				await Device.init();
			}
		} );

		let viewer: ( Viewer | null ) = null;
		this.afterEach ( function ()
		{
			viewer?.destroy();
			viewer = null;
		} );

		describe ( "Events", function ()
		{
			it ( "Should tell the listeners about each mouse and key event, in order", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() ); // So nothing navigates.
				const received = listenToAll ( v );

				drag ( v );
				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: 100 } ) );
				v.mouseOut ( mouse ( "mouseleave", { x: 110, y: 100 } ) );
				v.mouseIn ( mouse ( "mouseenter", { x: 50, y: 60 } ) );
				v.keyDown ( key ( "keydown", "KeyQ" ) );
				v.keyUp ( key ( "keyup", "KeyQ" ) );

				expect ( typesOf ( received ) ).to.deep.equal ( [
					"mouse_down", "mouse_move", "mouse_drag", "mouse_up", "mouse_distance",
					"mouse_wheel", "mouse_out", "mouse_in", "key_down", "key_up",
				] );
			} );

			it ( "Should give the event handler every mouse and key event", function ()
			{
				const v = viewer = makeViewer();
				const handler = new RecordingHandler();
				v.pushEventHandler ( handler );

				drag ( v );
				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: 100 } ) );
				v.mouseOut ( mouse ( "mouseleave", { x: 110, y: 100 } ) );
				v.mouseIn ( mouse ( "mouseenter", { x: 50, y: 60 } ) );
				v.keyDown ( key ( "keydown", "KeyQ" ) );
				v.keyUp ( key ( "keyup", "KeyQ" ) );

				expect ( typesOf ( handler.received ) ).to.deep.equal ( [
					"mouse_down", "mouse_move", "mouse_drag", "mouse_up", "mouse_distance",
					"mouse_wheel", "mouse_out", "mouse_in", "key_down", "key_up",
				] );
			} );

			it ( "Should give the handler and the listeners the same mouse_distance event, with the distance", function ()
			{
				const v = viewer = makeViewer();
				const handler = new RecordingHandler();
				v.pushEventHandler ( handler );
				const received = listenToAll ( v );

				drag ( v );

				const fromHandler = handler.received[4].event;
				const fromListener = received[4].event;
				expect ( fromHandler.type ).to.equal ( "mouse_distance" );
				expect ( fromHandler ).to.equal ( fromListener );
				expect ( ( fromHandler as IMouseDistanceEvent ).distance ).to.equal ( 10 );
				expect ( ( fromHandler as IMouseDistanceEvent ).button ).to.equal ( 0 );
			} );

			it ( "Should give the handler each event before the listeners", function ()
			{
				const v = viewer = makeViewer();
				const order: string[] = [];
				class Handler extends RecordingHandler
				{
					public override handleEvent ( event: IEvent ) : boolean
					{
						order.push ( `handler ${event.type}` );
						return false;
					}
				}
				v.pushEventHandler ( new Handler() );
				v.clientListeners.add ( "mouse_down", ( event: IEvent ) => { order.push ( `listener ${event.type}` ); } );
				v.clientListeners.add ( "mouse_move", ( event: IEvent ) => { order.push ( `listener ${event.type}` ); } );
				v.clientListeners.add ( "mouse_drag", ( event: IEvent ) => { order.push ( `listener ${event.type}` ); } );

				v.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, buttons: 1 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 101, y: 100, buttons: 1 } ) );

				expect ( order ).to.deep.equal ( [
					"handler mouse_down", "listener mouse_down",
					"handler mouse_move", "listener mouse_move",
					"handler mouse_drag", "listener mouse_drag",
				] );
			} );

			it ( "Should send mouse_drag as its own event, so the mouse_move event stays a move", function ()
			{
				const v = viewer = makeViewer();
				const handler = new RecordingHandler();
				v.pushEventHandler ( handler );
				const received = listenToAll ( v );

				v.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, buttons: 1 } ) );
				const input = mouse ( "mousemove", { x: 101, y: 100, buttons: 1 } );
				v.mouseMove ( input );

				for ( const list of [ received, handler.received ] )
				{
					const [ , move, drag ] = list;
					expect ( move.type ).to.equal ( "mouse_move" );
					expect ( drag.type ).to.equal ( "mouse_drag" );
					expect ( move.event.type ).to.equal ( "mouse_move" );
					expect ( drag.event.type ).to.equal ( "mouse_drag" );
					expect ( drag.event ).to.not.equal ( move.event );

					// Both have the same input state.
					expect ( drag.event.event ).to.equal ( input );
					expect ( move.event.event ).to.equal ( input );
					expect ( drag.event.current ).to.deep.equal ( move.event.current );
					expect ( drag.event.previous ).to.deep.equal ( move.event.previous );
					expect ( drag.event.pressed ).to.deep.equal ( move.event.pressed );
					expect ( Array.from ( drag.event.buttonsDown ) ).to.deep.equal ( Array.from ( move.event.buttonsDown ) );
				}

				// The handler and the listeners get the same objects.
				expect ( received[1].event ).to.equal ( handler.received[1].event );
				expect ( received[2].event ).to.equal ( handler.received[2].event );
			} );

			it ( "Should send mouse_move without mouse_drag when no button is down", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				v.mouseMove ( mouse ( "mousemove", { x: 100, y: 100 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 101, y: 100 } ) );

				expect ( typesOf ( received ) ).to.deep.equal ( [ "mouse_move", "mouse_move" ] );
			} );

			it ( "Should know when the last mouse move happened, and how long it took", function ()
			{
				const v = viewer = makeViewer();

				// Nothing happened yet.
				expect ( v.mouseMoveTime ).to.be.null;
				expect ( v.mouseMoveDuration ).to.be.null;

				// The first move is timed from when the button was pressed.
				v.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, buttons: 1, time: 1000 } ) );
				expect ( v.mouseMoveTime ).to.equal ( 1000 );
				v.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons: 1, time: 1016 } ) );
				expect ( v.mouseMoveTime ).to.equal ( 1016 );
				expect ( v.mouseMoveDuration ).to.equal ( 16 );

				// The next one is timed from the move before it.
				v.mouseMove ( mouse ( "mousemove", { x: 112, y: 100, buttons: 1, time: 1066 } ) );
				expect ( v.mouseMoveTime ).to.equal ( 1066 );
				expect ( v.mouseMoveDuration ).to.equal ( 50 );

				// Letting go is not a move.
				v.mouseUp ( mouse ( "mouseup", { x: 112, y: 100, time: 1200 } ) );
				expect ( v.mouseMoveTime ).to.equal ( 1066 );
				expect ( v.mouseMoveDuration ).to.equal ( 50 );

				// The time away from the canvas doesn't count.
				v.mouseOut ( mouse ( "mouseleave", { x: 0, y: 100, time: 2000 } ) );
				v.mouseIn ( mouse ( "mouseenter", { x: 0, y: 100, time: 5000 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 5, y: 100, time: 5010 } ) );
				expect ( v.mouseMoveDuration ).to.equal ( 10 );
			} );

			it ( "Should send no mouse_distance when there was no earlier mouse point", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				v.mouseUp ( mouse ( "mouseup", { x: 100, y: 100 } ) );

				expect ( typesOf ( received ) ).to.deep.equal ( [ "mouse_up" ] );
			} );

			it ( "Should ignore a mouse move that jumps too far, but remember where it went", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );
				const max = v.options.distance.mouse_move_max;

				const warnings: string[] = [];
				const original = console.warn;
				console.warn = ( ...args: unknown[] ) => { warnings.push ( args.join ( " " ) ); };
				try
				{
					v.mouseMove ( mouse ( "mousemove", { x: 10, y: 10 } ) );
					v.mouseMove ( mouse ( "mousemove", { x: ( 10 + max + 1 ), y: 10, buttons: 1 } ) );
				}
				finally
				{
					console.warn = original;
				}

				expect ( typesOf ( received ) ).to.deep.equal ( [ "mouse_move" ] );
				expect ( warnings.length ).to.equal ( 1 );
				expect ( v.mouseCurrent ).to.deep.equal ( [ ( 10 + max + 1 ), 10 ] );
				expect ( v.mousePrevious ).to.deep.equal ( [ 10, 10 ] );

				// A move just as far is not too far.
				v.mouseMove ( mouse ( "mousemove", { x: ( 10 + max + 1 + max ), y: 10 } ) );
				expect ( typesOf ( received ) ).to.deep.equal ( [ "mouse_move", "mouse_move" ] );
			} );

			it ( "Should send pre_render and post_render around each frame", function ()
			{
				const v = viewer = makeViewer();
				const received = listenToAll ( v );

				v.render();
				v.render();

				expect ( typesOf ( received ) ).to.deep.equal ( [ "pre_render", "post_render", "pre_render", "post_render" ] );
				expect ( received[0].event.event ).to.be.undefined;
			} );

			it ( "Should give each event the viewer and the original DOM event", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				const down = mouse ( "mousedown", { x: 100, y: 100 } );
				const keyDown = key ( "keydown", "KeyQ" );
				v.mouseDown ( down );
				v.keyDown ( keyDown );

				expect ( received[0].event.viewer ).to.equal ( v );
				expect ( received[0].event.event ).to.equal ( down );
				expect ( received[1].event.event ).to.equal ( keyDown );
			} );
		} );

		describe ( "Input state", function ()
		{
			it ( "Should keep the mouse points and buttons through a press, drag, and release", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				v.mouseDown ( mouse ( "mousedown", { x: 10, y: 20, button: 0, buttons: 1 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 13, y: 24, buttons: 1 } ) );
				v.mouseUp ( mouse ( "mouseup", { x: 13, y: 24, button: 0 } ) );

				const [ down, move, , up, distance ] = received.map ( ( item ) => item.event );

				expect ( down.current ).to.deep.equal ( [ 10, 20 ] );
				expect ( down.pressed ).to.deep.equal ( [ 10, 20 ] );
				expect ( down.released ).to.be.null;
				expect ( Array.from ( down.buttonsDown ) ).to.deep.equal ( [ 0 ] );

				expect ( move.previous ).to.deep.equal ( [ 10, 20 ] );
				expect ( move.current ).to.deep.equal ( [ 13, 24 ] );
				expect ( move.pressed ).to.deep.equal ( [ 10, 20 ] );
				expect ( Array.from ( move.buttonsDown ) ).to.deep.equal ( [ 0 ] );

				expect ( up.current ).to.deep.equal ( [ 13, 24 ] );
				expect ( up.previous ).to.deep.equal ( [ 10, 20 ] );
				expect ( up.pressed ).to.deep.equal ( [ 10, 20 ] );
				expect ( up.released ).to.deep.equal ( [ 13, 24 ] );
				expect ( up.buttonsDown.size ).to.equal ( 0 );

				// The distance is from the point before the last one.
				const d = ( distance as IMouseDistanceEvent );
				expect ( d.distance ).to.equal ( 5 );
				expect ( d.button ).to.equal ( 0 );
				expect ( d.released ).to.deep.equal ( [ 13, 24 ] );

				// Pressed and released are forgotten after the release.
				expect ( v.mousePressed ).to.be.null;
				expect ( v.mouseReleased ).to.be.null;
				expect ( v.mouseCurrent ).to.deep.equal ( [ 13, 24 ] );
			} );

			it ( "Should keep the keys that are down", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				v.keyDown ( key ( "keydown", "ShiftLeft" ) );
				v.keyDown ( key ( "keydown", "KeyA" ) );
				v.keyUp ( key ( "keyup", "ShiftLeft" ) );

				const sets = received.map ( ( item ) => Array.from ( item.event.keysDown ).sort() );
				expect ( sets ).to.deep.equal ( [ [ "ShiftLeft" ], [ "KeyA", "ShiftLeft" ], [ "KeyA" ] ] );
				expect ( Array.from ( v.keysDown ) ).to.deep.equal ( [ "KeyA" ] );
			} );

			it ( "Should give each event its own copy of the keys and buttons", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				v.keyDown ( key ( "keydown", "KeyA" ) );
				v.mouseDown ( mouse ( "mousedown", { x: 1, y: 1, button: 0, buttons: 1 } ) );
				v.keyUp ( key ( "keyup", "KeyA" ) );
				v.mouseUp ( mouse ( "mouseup", { x: 1, y: 1, button: 0 } ) );

				expect ( Array.from ( received[0].event.keysDown ) ).to.deep.equal ( [ "KeyA" ] );
				expect ( Array.from ( received[1].event.buttonsDown ) ).to.deep.equal ( [ 0 ] );
				expect ( received[0].event.keysDown ).to.not.equal ( v.keysDown );
				expect ( received[1].event.buttonsDown ).to.not.equal ( v.mouseButtonsDown );
			} );

			it ( "Should forget the buttons, keys, and points when the mouse leaves", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );

				v.keyDown ( key ( "keydown", "KeyA" ) );
				v.mouseDown ( mouse ( "mousedown", { x: 10, y: 10, button: 0, buttons: 1 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 11, y: 10, buttons: 1 } ) );
				v.mouseOut ( mouse ( "mouseleave", { x: 11, y: 10 } ) );

				expect ( v.mouseButtonsDown.size ).to.equal ( 0 );
				expect ( v.keysDown.size ).to.equal ( 0 );
				expect ( v.mouseCurrent ).to.be.null;
				expect ( v.mousePrevious ).to.be.null;
			} );

			it ( "Should start over when the mouse comes back, at the event's offset point", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );

				// The canvas is not at the window's corner, so the client point
				// is different.
				v.keyDown ( key ( "keydown", "KeyA" ) );
				v.mouseIn ( mouse ( "mouseenter", { x: 30, y: 40, client: [ 130, 240 ] } ) );

				expect ( v.mouseButtonsDown.size ).to.equal ( 0 );
				expect ( v.keysDown.size ).to.equal ( 0 );
				expect ( v.mouseCurrent ).to.deep.equal ( [ 30, 40 ] );
				expect ( v.mousePrevious ).to.be.null;
			} );
		} );

		describe ( "Navigation", function ()
		{
			it ( "Should rotate when dragging with the left button", function ()
			{
				const v = viewer = makeViewer();
				const before = viewMatrixOf ( v );
				drag ( v, 0 );
				expect ( viewMatrixOf ( v ) ).to.not.deep.equal ( before );
			} );

			it ( "Should keep the same point of the trackball sphere under the mouse", function ()
			{
				// Wide, tall, and square viewers.
				const sizes = [ [ 320, 200 ], [ 200, 320 ], [ 200, 200 ] ];
				for ( const [ width, height ] of sizes )
				{
					const message = `${width} x ${height}`;
					const v = makeViewer ( { noMouseEvents: true, noKeyboardEvents: true } );
					v.resize ( width, height );
					const navBase = ( v.navBase as Trackball );

					// Return the point on the sphere that's under this mouse point,
					// in the model's space, so that it turns with the trackball.
					const getPoint = ( screenPoint: IVector2 ) : IVector3 =>
					{
						const { center, radius } = navBase.makeSphere ( v )!;
						const line = v.makeLine ( { screenPoint, viewMatrix: [ ...IDENTITY_MATRIX ] } )!;
						const { u1, u2 } = intersectLineSphere ( { line, sphere: new Sphere ( center, radius ) } );
						const point = line.getPoint ( Math.min ( u1!, u2! ) );
						const inverse = mat4.invert ( mat4.create(), navBase.viewMatrix )!;
						vec3.transformMat4 ( point, point, inverse );
						return point;
					};

					// Drag along a path that turns a corner.
					const path: IVector2[] = [ [ 100, 100 ], [ 120, 95 ], [ 150, 110 ], [ 140, 150 ], [ 90, 140 ] ];
					const start = getPoint ( path[0] );
					for ( let i = 1; i < path.length; ++i )
					{
						v.mousePrevious = path[i - 1];
						v.mouseCurrent = path[i];
						const [ x, y ] = path[i];
						const event = v.makeEvent ( "mouse_drag", mouse ( "mousemove", { x, y, buttons: 1 } ) );
						expect ( navBase.mouseRotate ( { event, scale: 1 } ), message ).to.not.equal ( null );
						expect ( vec3.distance ( getPoint ( path[i] ), start ), message ).to.be.lessThan ( 1e-6 );
					}
					v.destroy();
				}
			} );

			it ( "Should make the trackball sphere touch the view-volume's sides that are farther apart", function ()
			{
				const v = viewer = makeViewer ( { noMouseEvents: true, noKeyboardEvents: true } );
				const navBase = ( v.navBase as Trackball );
				const { distance } = navBase;

				// With a 45 degree field of view, this is the slope of the top.
				const slope = Math.tan ( Math.PI / 8 );

				// The last one is so wide that the sphere would have the eye-point
				// inside it if it was as wide as the view-volume at its center.
				const sizes = [ [ 200, 200, slope ], [ 400, 200, 2 * slope ], [ 200, 400, slope ], [ 800, 200, 4 * slope ] ];
				for ( const [ width, height, side ] of sizes )
				{
					const message = `${width} x ${height}`;
					v.resize ( width, height );
					const { center, radius } = navBase.makeSphere ( v )!;
					expect ( center[2], message ).to.be.closeTo ( -distance, 1e-9 );
					expect ( radius, message ).to.be.closeTo ( distance * Math.sin ( Math.atan ( side ) ), 1e-6 );
					expect ( radius, message ).to.be.lessThan ( distance );
				}
			} );

			it ( "Should not rotate when the mouse is in a corner, off the trackball sphere", function ()
			{
				const v = viewer = makeViewer ( { noMouseEvents: true, noKeyboardEvents: true } );
				for ( const [ width, height ] of [ [ 200, 200 ], [ 400, 200 ], [ 200, 400 ] ] )
				{
					v.resize ( width, height );
					v.mousePrevious = [ 2, 2 ];
					v.mouseCurrent = [ 6, 2 ];
					const event = v.makeEvent ( "mouse_drag", mouse ( "mousemove", { x: 6, y: 2, buttons: 1 } ) );
					expect ( v.navBase.mouseRotate ( { event, scale: 1 } ), `${width} x ${height}` ).to.equal ( null );
				}
			} );

			it ( "Should rotate the same amount for models of any size", function ()
			{
				// Return the rotation from the same drag for a model of this size.
				const getRotation = ( radius: number ) : number[] =>
				{
					const v = makeViewer ( { noMouseEvents: true, noKeyboardEvents: true } );
					v.modelScene = new SphereNode ( { center: [ 0, 0, 0 ], radius } );
					v.viewAll ( { animate: false } );
					v.mousePrevious = [ 100, 100 ];
					v.mouseCurrent = [ 140, 120 ];
					const event = v.makeEvent ( "mouse_drag", mouse ( "mousemove", { x: 140, y: 120, buttons: 1 } ) );
					expect ( v.navBase.mouseRotate ( { event, scale: 1 } ), `radius ${radius}` ).to.not.equal ( null );
					const { rotation } = ( v.navBase.getInternalState() as ITrackballState );
					v.destroy();
					return [ ...rotation ];
				};

				const expected = getRotation ( 1 );
				for ( const radius of [ 1e-4, 1e4 ] )
				{
					const actual = getRotation ( radius );
					for ( let i = 0; i < 4; ++i )
					{
						expect ( actual[i], `radius ${radius}` ).to.be.closeTo ( expected[i], 1e-6 );
					}
				}
			} );

			it ( "Should multiply the angle by the scale once, in both rotation modes", function ()
			{
				const modes: IRotationMode[] = [ "track_ball", "turn_table" ];
				for ( const mode of modes )
				{
					// Return the angle, in radians, from the same drag at this scale.
					const getAngle = ( scale: number ) : number =>
					{
						const viewer = makeViewer ( { noMouseEvents: true, noKeyboardEvents: true } );
						const navBase = ( viewer.navBase as Trackball );
						navBase.mode = mode;
						viewer.mousePrevious = [ 100, 100 ];
						viewer.mouseCurrent = [ 140, 100 ];
						const event = viewer.makeEvent ( "mouse_drag", mouse ( "mousemove", { x: 140, y: 100, buttons: 1 } ) );
						navBase.mouseRotate ( { event, scale } );
						const { rotation } = ( navBase.getInternalState() as ITrackballState );
						viewer.destroy();
						const [ x, y, z, w ] = rotation;
						return ( 2 * Math.atan2 ( Math.hypot ( x, y, z ), w ) );
					};

					const full = getAngle ( 1 );
					expect ( full, mode ).to.be.greaterThan ( 0.01 );
					expect ( getAngle ( 0.1 ), mode ).to.be.closeTo ( full * 0.1, 1e-6 );
				}
			} );

			it ( "Should move when dragging with the right button", function ()
			{
				const v = viewer = makeViewer();
				const before = viewMatrixOf ( v );
				drag ( v, 2 );
				const after = viewMatrixOf ( v );
				expect ( after ).to.not.deep.equal ( before );

				// Moving doesn't rotate.
				expect ( after.slice ( 0, 12 ) ).to.deep.equal ( before.slice ( 0, 12 ) );
			} );

			it ( "Should zoom in and out with the wheel", function ()
			{
				const v = viewer = makeViewer();
				const distance = () => Math.abs ( v.viewMatrix[14] );
				const start = distance();

				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: 100 } ) );
				const out = distance();
				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: -100 } ) );
				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: -100 } ) );
				const back = distance();

				expect ( out ).to.be.greaterThan ( start );
				expect ( back ).to.be.lessThan ( out );
			} );

			it ( "Should not navigate when another event handler is on top", function ()
			{
				const v = viewer = makeViewer();
				const handler = new RecordingHandler();
				v.pushEventHandler ( handler );
				const before = viewMatrixOf ( v );

				drag ( v, 0 );
				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: 100 } ) );
				expect ( viewMatrixOf ( v ) ).to.deep.equal ( before );

				// The navigator gets the events again once it's popped.
				expect ( v.popEventHandler() ).to.equal ( handler );
				drag ( v, 0 );
				expect ( viewMatrixOf ( v ) ).to.not.deep.equal ( before );
			} );

			it ( "Should run a key's command, and stop the browser's own action for it", function ()
			{
				const v = viewer = makeViewer();
				const grid = v.getDecorator ( Grid.getClassName() );
				expect ( grid ).to.exist;
				const visible = grid?.visible;

				const down = key ( "keydown", "KeyG" );
				v.keyDown ( down );
				expect ( grid?.visible ).to.equal ( !visible );
				expect ( down.defaultPrevented ).to.be.true;

				// A key without a command is left to the browser.
				const other = key ( "keydown", "F5" );
				v.keyUp ( key ( "keyup", "KeyG" ) );
				v.keyDown ( other );
				expect ( other.defaultPrevented ).to.be.false;
			} );

			it ( "Should let the event handler decide whether the browser's action is stopped", function ()
			{
				const v = viewer = makeViewer();
				const handler = new RecordingHandler();
				v.pushEventHandler ( handler );

				const first = key ( "keydown", "KeyQ" );
				v.keyDown ( first );
				expect ( first.defaultPrevented ).to.be.false;

				handler.handled = true;
				const second = key ( "keyup", "KeyQ" );
				v.keyUp ( second );
				expect ( second.defaultPrevented ).to.be.true;
			} );

			it ( "Should throw the model when the mouse is let go while moving", function ()
			{
				const v = viewer = makeViewer();
				const { nav } = v.animations;
				const started: number[] = [];
				nav.start = ( duration: number ) => { started.push ( duration ); };

				// A drag that ends while moving starts the rotation's animation.
				drag ( v, 0 );
				expect ( nav.name ).to.not.be.null;
				expect ( started ).to.deep.equal ( [ v.options.duration.mouse_throw ] );

				// Not when the mouse stopped before it was let go.
				started.length = 0;
				v.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, button: 0, buttons: 1 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons: 1 } ) );
				v.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons: 1 } ) );
				v.mouseUp ( mouse ( "mouseup", { x: 110, y: 100, button: 0 } ) );
				expect ( started ).to.deep.equal ( [] );

				// Nor when animations aren't allowed.
				v.options.animations.allow = false;
				drag ( v, 0 );
				expect ( started ).to.deep.equal ( [] );
			} );

			it ( "Should not throw the model when the mouse held still before it was let go", function ()
			{
				const v = viewer = makeViewer();
				const { nav } = v.animations;
				const started: number[] = [];
				nav.start = ( duration: number ) => { started.push ( duration ); };

				// Drag, and let go this long after the last move.
				const release = ( wait: number ) =>
				{
					v.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, buttons: 1, time: 1000 } ) );
					v.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons: 1, time: 1016 } ) );
					v.mouseUp ( mouse ( "mouseup", { x: 110, y: 100, time: ( 1016 + wait ) } ) );
				};

				// It held still for too long.
				const { mouse_stopped: stopped } = v.options.duration;
				release ( stopped + 1 );
				expect ( started ).to.deep.equal ( [] );

				// It was still moving.
				release ( stopped );
				expect ( started ).to.deep.equal ( [ v.options.duration.mouse_throw ] );
			} );

			it ( "Should forget the earlier move when a mouse move doesn't navigate", function ()
			{
				// Rotate and move.
				for ( const button of [ 0, 2 ] )
				{
					const v = makeViewer();
					const { nav } = v.animations;
					const buttons = ( ( 2 === button ) ? 2 : 1 );

					// This move navigates, so a throw would repeat it.
					v.mouseDown ( mouse ( "mousedown", { x: 100, y: 100, button, buttons } ) );
					v.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons } ) );
					expect ( nav.name, `button ${button}` ).to.not.be.null;

					// This one doesn't, so there's nothing to throw.
					v.mouseMove ( mouse ( "mousemove", { x: 110, y: 100, buttons } ) );
					expect ( nav.name, `button ${button}` ).to.be.null;
					v.destroy();
				}
			} );

			it ( "Should stop an animation when a button is pressed or the wheel turns", function ()
			{
				const v = viewer = makeViewer();
				const { nav } = v.animations;
				nav.set ( "test", () => { /* Nothing. */ } );
				v.mouseDown ( mouse ( "mousedown", { x: 1, y: 1, button: 1, buttons: 4 } ) );
				expect ( nav.name ).to.be.null;

				nav.set ( "test", () => { /* Nothing. */ } );
				v.mouseWheel ( new WheelEvent ( "wheel", { deltaY: 0 } ) );
				expect ( nav.name ).to.be.null;
			} );
		} );

		describe ( "Page events", function ()
		{
			it ( "Should handle the canvas's mouse events, unless told not to", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				const canvas = v.canvas;
				canvas.dispatchEvent ( new MouseEvent ( "mousedown", { button: 0, buttons: 1, cancelable: true } ) );
				canvas.dispatchEvent ( new MouseEvent ( "mouseup", { button: 0, cancelable: true } ) );
				canvas.dispatchEvent ( new WheelEvent ( "wheel", { deltaY: 1, cancelable: true } ) );
				canvas.dispatchEvent ( new MouseEvent ( "mouseleave", { cancelable: true } ) );
				canvas.dispatchEvent ( new MouseEvent ( "mouseenter", { cancelable: true } ) );
				const menu = new MouseEvent ( "contextmenu", { cancelable: true } );
				canvas.dispatchEvent ( menu );

				expect ( typesOf ( received ) ).to.deep.equal ( [
					"mouse_down", "mouse_up", "mouse_wheel", "mouse_out", "mouse_in",
				] );
				expect ( menu.defaultPrevented ).to.be.true;

				// Without mouse listeners, and after it's destroyed, nothing.
				const quiet = makeViewer ( { noMouseEvents: true } );
				const none = listenToAll ( quiet );
				quiet.canvas.dispatchEvent ( new MouseEvent ( "mousedown", { cancelable: true } ) );
				quiet.destroy();
				expect ( none ).to.deep.equal ( [] );

				v.destroy();
				viewer = null;
				canvas.dispatchEvent ( new MouseEvent ( "mousedown", { cancelable: true } ) );
				expect ( received.length ).to.equal ( 5 );
			} );

			it ( "Should handle the page's key events only when using keyboard input", function ()
			{
				const v = viewer = makeViewer();
				v.pushEventHandler ( new RecordingHandler() );
				const received = listenToAll ( v );

				// Off by default.
				expect ( v.useKeyboardInput ).to.be.false;
				globalThis.dispatchEvent ( key ( "keydown", "KeyQ" ) );
				globalThis.dispatchEvent ( key ( "keyup", "KeyQ" ) );
				expect ( received ).to.deep.equal ( [] );

				// On, but a held key's repeats are ignored.
				v.useKeyboardInput = true;
				globalThis.dispatchEvent ( key ( "keydown", "KeyQ" ) );
				globalThis.dispatchEvent ( key ( "keydown", "KeyQ", true ) );
				globalThis.dispatchEvent ( key ( "keyup", "KeyQ" ) );
				expect ( typesOf ( received ) ).to.deep.equal ( [ "key_down", "key_up" ] );

				// Not after it's destroyed.
				v.destroy();
				viewer = null;
				globalThis.dispatchEvent ( key ( "keydown", "KeyQ" ) );
				expect ( received.length ).to.equal ( 2 );
			} );
		} );
	} );
}
