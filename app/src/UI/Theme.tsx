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
	name: string;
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
//	The viewer palettes to pick from, for each mode. The first one is what
//	the theme uses until another is picked. They're shown four in a row,
//	and each row is one kind. The backgrounds are soft so that the models
//	stand out, and each mode has one grid color, which they all work with.
//
///////////////////////////////////////////////////////////////////////////////

export type IViewerPaletteMode = ( "light" | "dark" );

export const VIEWER_PALETTES: Record < IViewerPaletteMode, IViewerPalette[] > = {
	light: [
		// Cool, with the default first.
		{ name: "Sky",       top: "#DDEEFF", bottom: "#778899", grid: "#000000" },
		{ name: "Mist",      top: "#EEF3F8", bottom: "#A7B4C2", grid: "#000000" },
		{ name: "Steel",     top: "#E1E7ED", bottom: "#7D8B99", grid: "#000000" },
		{ name: "Glacier",   top: "#E6F4F8", bottom: "#8AA8B2", grid: "#000000" },
		// Neutrals.
		{ name: "White",     top: "#FFFFFF", bottom: "#FFFFFF", grid: "#000000" },
		{ name: "Paper",     top: "#FFFFFF", bottom: "#D9DCDF", grid: "#000000" },
		{ name: "Silver",    top: "#F2F2F2", bottom: "#B4B4B4", grid: "#000000" },
		{ name: "Gray",      top: "#E2E2E2", bottom: "#8C8C8C", grid: "#000000" },
		// Warm.
		{ name: "Linen",     top: "#FAF5EE", bottom: "#CFC4B4", grid: "#000000" },
		{ name: "Sand",      top: "#F6EFE4", bottom: "#B3A58F", grid: "#000000" },
		{ name: "Stone",     top: "#EEEBE6", bottom: "#9C968D", grid: "#000000" },
		{ name: "Taupe",     top: "#E9E2DC", bottom: "#968A80", grid: "#000000" },
		// Soft tints.
		{ name: "Sage",      top: "#EEF3EA", bottom: "#9AA892", grid: "#000000" },
		{ name: "Seafoam",   top: "#EAF5F2", bottom: "#8FAFA6", grid: "#000000" },
		{ name: "Rose",      top: "#F8ECEE", bottom: "#B8A0A5", grid: "#000000" },
		{ name: "Lavender",  top: "#F0EDF6", bottom: "#A49EB6", grid: "#000000" },
		// Stronger colors.
		{ name: "Ocean",     top: "#CFE6F7", bottom: "#6890B0", grid: "#000000" },
		{ name: "Meadow",    top: "#DCEFD2", bottom: "#76996A", grid: "#000000" },
		{ name: "Sunset",    top: "#FCE3CC", bottom: "#C08A6A", grid: "#000000" },
		{ name: "Orchid",    top: "#EEDDF2", bottom: "#9A80A8", grid: "#000000" },
	],
	dark: [
		// Cool, with the default first.
		{ name: "Slate",     top: "#2B3440", bottom: "#0B0F14", grid: "#8899AA" },
		{ name: "Midnight",  top: "#1F2A3A", bottom: "#080C12", grid: "#8899AA" },
		{ name: "Steel",     top: "#333B44", bottom: "#101316", grid: "#8899AA" },
		{ name: "Deep sea",  top: "#1A3038", bottom: "#061015", grid: "#8899AA" },
		// Neutrals.
		{ name: "Charcoal",  top: "#3C3C3C", bottom: "#121212", grid: "#8899AA" },
		{ name: "Graphite",  top: "#2E2F31", bottom: "#0E0E0F", grid: "#8899AA" },
		{ name: "Smoke",     top: "#262626", bottom: "#050505", grid: "#8899AA" },
		{ name: "Black",     top: "#000000", bottom: "#000000", grid: "#8899AA" },
		// Warm.
		{ name: "Espresso",  top: "#3A2F28", bottom: "#100C09", grid: "#8899AA" },
		{ name: "Bronze",    top: "#3E3426", bottom: "#141008", grid: "#8899AA" },
		{ name: "Clay",      top: "#40302C", bottom: "#140E0C", grid: "#8899AA" },
		{ name: "Mocha",     top: "#362E2E", bottom: "#0F0C0C", grid: "#8899AA" },
		// Soft tints.
		{ name: "Forest",    top: "#24332A", bottom: "#0A100C", grid: "#8899AA" },
		{ name: "Teal",      top: "#1F3536", bottom: "#081011", grid: "#8899AA" },
		{ name: "Wine",      top: "#3D262C", bottom: "#12090C", grid: "#8899AA" },
		{ name: "Plum",      top: "#33293D", bottom: "#0E0A12", grid: "#8899AA" },
		// Stronger colors.
		{ name: "Navy",      top: "#1E2C55", bottom: "#060A18", grid: "#8899AA" },
		{ name: "Emerald",   top: "#1C3F31", bottom: "#06120D", grid: "#8899AA" },
		{ name: "Burgundy",  top: "#4A1E2A", bottom: "#14060A", grid: "#8899AA" },
		{ name: "Indigo",    top: "#2E2A60", bottom: "#0A0918", grid: "#8899AA" },
	],
};


///////////////////////////////////////////////////////////////////////////////
//
//	Create a theme and return it.
//
///////////////////////////////////////////////////////////////////////////////

export const theme = createTheme ( {
	colorSchemes: { // Uses system's default color mode.
		light: {
			palette: {
				viewer: VIEWER_PALETTES.light[0],
			},
		},
		dark: { // This makes dark mode available.
			palette: {
				viewer: VIEWER_PALETTES.dark[0],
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
