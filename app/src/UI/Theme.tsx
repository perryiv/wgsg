///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2025, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Module for the theme.
//
///////////////////////////////////////////////////////////////////////////////

import {
	alpha,
	createTheme,
	type Theme,
} from "@mui/material/styles";


///////////////////////////////////////////////////////////////////////////////
//
//	The colors of the viewer, which are in the palette so that they change
//	with the theme, like the colors of everything else. The background is a
//	gradient from the top color to the bottom one, and the grid's lines are
//	drawn in the grid color. All are CSS colors, written in hex.
//
///////////////////////////////////////////////////////////////////////////////

export interface IViewerPalette
{
	top: string;
	bottom: string;
	grid: string;
}

declare module "@mui/material/styles"
{
	interface Palette
	{
		viewer: IViewerPalette;
	}
	interface PaletteOptions
	{
		viewer?: IViewerPalette;
	}
}


///////////////////////////////////////////////////////////////////////////////
//
//	Create a theme and return it.
//
///////////////////////////////////////////////////////////////////////////////

export const theme = createTheme ( {
	colorSchemes: { // Uses system's default color mode.
		light: {
			palette: {
				viewer: {
					top: "#DDEEFF",
					bottom: "#778899",
					grid: "#000000",
				},
			},
		},
		dark: { // This makes dark mode available.
			palette: {
				viewer: {
					top: "#2B3440",
					bottom: "#0B0F14",
					grid: "#8899AA",
				},
			},
		},
	},
} );


///////////////////////////////////////////////////////////////////////////////
//
//	The see-through background that the panels over the viewer share. It
//	becomes more opaque while the mouse is over the panel, so that it's
//	easier to read. This is "sx" and not "style" because a style would
//	override the hover.
//
///////////////////////////////////////////////////////////////////////////////

export const panelBackground = ( theme: Theme ) => ( {
	backgroundColor: alpha ( theme.palette.background.paper, 0.33 ),
	transition: "background-color 0.3s",
	"&:hover": {
		backgroundColor: alpha ( theme.palette.background.paper, 0.85 ),
	},
} );
