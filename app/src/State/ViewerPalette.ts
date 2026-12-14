///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	State for the viewer palette picked for each mode, light and dark. It's
//	saved in the browser, so it's used next time too.
//
///////////////////////////////////////////////////////////////////////////////

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useTheme } from "@mui/material";
import {
	type IViewerPalette,
	type IViewerPaletteMode,
	VIEWER_PALETTES,
} from "../UI/Theme";


///////////////////////////////////////////////////////////////////////////////
//
//	Types for the store.
//
///////////////////////////////////////////////////////////////////////////////

export interface IViewerPaletteStore
{
	// The name of the palette picked for each mode, or null for the
	// theme's own.
	names: Record < IViewerPaletteMode, ( string | null ) >;
	setName: ( mode: IViewerPaletteMode, name: string ) => void;
}


///////////////////////////////////////////////////////////////////////////////
//
//	Make the store.
//
///////////////////////////////////////////////////////////////////////////////

export const useViewerPaletteStore = create < IViewerPaletteStore > () ( persist ( ( set ) => (
{
	names: { light: null, dark: null },

	setName: ( mode: IViewerPaletteMode, name: string ) =>
	{
		set ( ( current ) => ( { names: { ...current.names, [ mode ]: name } } ) );
	},
} ),
{
	// The key in the browser's local storage.
	name: "wgsg-viewer-palette",
} ) );


///////////////////////////////////////////////////////////////////////////////
//
//	Return the viewer palette to use now: the one picked for the theme's
//	mode, or the theme's own if none was picked or it's no longer a choice.
//
///////////////////////////////////////////////////////////////////////////////

export const useViewerPalette = () : IViewerPalette =>
{
	const { palette } = useTheme();
	const name = useViewerPaletteStore ( ( store ) => store.names[palette.mode] );
	const picked = VIEWER_PALETTES[palette.mode].find ( ( item ) => ( item.name === name ) );
	return ( picked ?? palette.viewer );
}
