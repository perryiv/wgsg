///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	State container for viewers.
//
///////////////////////////////////////////////////////////////////////////////

import { create } from "zustand";
import { Viewer } from "../../../lib/src/Viewers";
import type { Node } from "../../../lib/src/Scene";
	

///////////////////////////////////////////////////////////////////////////////
//
//	Types used below.
//
///////////////////////////////////////////////////////////////////////////////

export interface IViewerState
{
	viewer: ( Viewer | null );
	boxesVisible: boolean;
	edgesVisible: boolean;
	twoSidedLighting: boolean;
	cullBackFaces: boolean;
	sceneName: ( string | null ); // The name of the sample that's shown, if any.
}

export interface IOpenRequest
{
	viewerId: string;
	file: File;
}

export interface ISceneRequest
{
	viewerId: string;
	name: string;
}

export interface IViewerStore
{
	viewers: Map < string, IViewerState >;
	current: ( string | null );
	openRequest: ( IOpenRequest | null );
	sceneRequest: ( ISceneRequest | null );

	requestOpenFile: ( file: File, viewerId?: string ) => void;
	clearOpenRequest: () => void;
	requestScene: ( name: string, viewerId?: string ) => void;
	clearSceneRequest: () => void;
	setCurrentViewer: ( id: ( string | null ) ) => void;
	setViewerState: ( id: string, state: IViewerState ) => void;
	createViewerState: () => IViewerState;
	removeViewerState: ( id: string ) => void;
	clearViewerStates: () => void;
}


///////////////////////////////////////////////////////////////////////////////
//
//	The names of the files the models were read from.
//
///////////////////////////////////////////////////////////////////////////////

export const modelNames = new WeakMap < Node, string > ();


///////////////////////////////////////////////////////////////////////////////
//
//	The store of viewers and their states.
//
///////////////////////////////////////////////////////////////////////////////

export const useViewerStore = create < IViewerStore > () ( ( set, get ) => (
{
	viewers: new Map < string, IViewerState > (),
	current: null as ( string | null ),
	openRequest: null as ( IOpenRequest | null ),
	sceneRequest: null as ( ISceneRequest | null ),

	// Ask the viewer to open the file. Without a viewer, it's the current one.
	// The viewer component watches for this and reads the file.
	requestOpenFile: ( file: File, viewerId?: string ) : void =>
	{
		const id = ( viewerId ?? get().current );
		if ( !id )
		{
			console.warn ( `No viewer to open file: ${file.name}` );
			return;
		}

		set ( () =>
		{
			return { openRequest: { viewerId: id, file } };
		} )
	},

	clearOpenRequest: () : void =>
	{
		set ( () =>
		{
			return { openRequest: null };
		} )
	},

	// Ask the viewer to show the scene made in code. Without a viewer, it's
	// the current one. The viewer component watches for this.
	requestScene: ( name: string, viewerId?: string ) : void =>
	{
		const id = ( viewerId ?? get().current );
		if ( !id )
		{
			console.warn ( `No viewer to show scene: ${name}` );
			return;
		}

		set ( () =>
		{
			return { sceneRequest: { viewerId: id, name } };
		} )
	},

	clearSceneRequest: () : void =>
	{
		set ( () =>
		{
			return { sceneRequest: null };
		} )
	},

	setCurrentViewer: ( id: ( string | null ) ) : void =>
	{
		if ( id === get().current )
		{
			return;
		}

		set ( () =>
		{
			return { current: id };
		} )

		set ( ( store: IViewerStore ) =>
		{
			const next = new Map ( store.viewers );
			for ( const [ key, value ] of next )
			{
				const { viewer } = value;
				if ( viewer )
				{
					viewer.useKeyboardInput = ( key === id );
				}
			}
			return { viewers: next };
		} )
	},

	setViewerState: ( id: string, state: IViewerState ) : void =>
	{
		const current = get().viewers.get ( id );

		if ( state !== current )
		{
			set ( ( store: IViewerStore ) =>
			{
				const next = new Map ( store.viewers );
				next.set ( id, state );
				return { viewers: next };
			} )
		}
	},

	createViewerState: () : IViewerState =>
	{
		return {
			viewer: null,
			boxesVisible: false,
			edgesVisible: false,
			twoSidedLighting: false,
			cullBackFaces: true,
			sceneName: null,
		};
	},

	removeViewerState: ( id: string ) : void =>
	{
		set ( ( store: IViewerStore ) =>
		{
			const next = new Map ( store.viewers );
			next.delete ( id );
			return { viewers: next };
		} )
	},

	clearViewerStates: () : void =>
	{
		set ( () =>
		{
			return (
			{
				viewers: new Map < string, IViewerState > ()
			} );
		} );
	}
} ) );
