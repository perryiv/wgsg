///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	State for the viewer palette picked for each mode, light and dark, and
//	for the user's own colors for each mode. It's saved in the browser, so
//	it's used next time too.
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

	// The user's own colors for each mode, or null if there are none yet.
	customs: Record < IViewerPaletteMode, ( IViewerPalette | null ) >;

	// Pick the palette with this name.
	setName: ( mode: IViewerPaletteMode, name: string ) => void;

	// Set the user's own colors, and pick them.
	setCustom: ( mode: IViewerPaletteMode, colors: Readonly<IViewerPalette> ) => void;
}


///////////////////////////////////////////////////////////////////////////////
//
//	The name of the palette that has the user's own colors.
//
///////////////////////////////////////////////////////////////////////////////

export const CUSTOM_PALETTE_NAME = "Custom";


///////////////////////////////////////////////////////////////////////////////
//
//	Make the store.
//
///////////////////////////////////////////////////////////////////////////////

export const useViewerPaletteStore = create < IViewerPaletteStore > () ( persist ( ( set ) => (
{
	names: { light: null, dark: null },
	customs: { light: null, dark: null },

	setName: ( mode: IViewerPaletteMode, name: string ) =>
	{
		set ( ( current ) => ( { names: { ...current.names, [ mode ]: name } } ) );
	},

	setCustom: ( mode: IViewerPaletteMode, colors: Readonly<IViewerPalette> ) =>
	{
		const custom = { ...colors, name: CUSTOM_PALETTE_NAME };
		set ( ( current ) => (
		{
			names: { ...current.names, [ mode ]: CUSTOM_PALETTE_NAME },
			customs: { ...current.customs, [ mode ]: custom },
		} ) );
	},
} ),
{
	// The key in the browser's local storage.
	name: "wgsg-viewer-palette",
} ) );


///////////////////////////////////////////////////////////////////////////////
//
//	Return the viewer palette to use now: the one picked for the theme's
//	mode, which may be the user's own colors, or the theme's own if none was
//	picked or it's no longer a choice.
//
///////////////////////////////////////////////////////////////////////////////

export const useViewerPalette = () : IViewerPalette =>
{
	const { palette } = useTheme();
	const name = useViewerPaletteStore ( ( store ) => store.names[palette.mode] );
	const custom = useViewerPaletteStore ( ( store ) => store.customs[palette.mode] );
	if ( custom && ( CUSTOM_PALETTE_NAME === name ) )
	{
		return custom;
	}
	const picked = VIEWER_PALETTES[palette.mode].find ( ( item ) => ( item.name === name ) );
	return ( picked ?? palette.viewer );
}
