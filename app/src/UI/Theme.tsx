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
//	the theme uses until another is picked.
//
///////////////////////////////////////////////////////////////////////////////

export type IViewerPaletteMode = ( "light" | "dark" );

export const VIEWER_PALETTES: Record < IViewerPaletteMode, IViewerPalette[] > = {
	light: [
		{ name: "Sky",       top: "#DDEEFF", bottom: "#778899", grid: "#000000" },
		{ name: "Paper",     top: "#FFFFFF", bottom: "#C8CCD0", grid: "#000000" },
		{ name: "White",     top: "#FFFFFF", bottom: "#FFFFFF", grid: "#000000" },
		{ name: "Silver",    top: "#F0F0F0", bottom: "#A0A0A0", grid: "#000000" },
		{ name: "Sand",      top: "#F7EEDF", bottom: "#A89880", grid: "#000000" },
		{ name: "Mint",      top: "#E6F5EE", bottom: "#7A9A8C", grid: "#000000" },
		{ name: "Rose",      top: "#FBE9EC", bottom: "#A88890", grid: "#000000" },
		{ name: "Lavender",  top: "#EEE8F8", bottom: "#8C84A8", grid: "#000000" },
		{ name: "Peach",     top: "#FFEEDD", bottom: "#B8907A", grid: "#000000" },
		{ name: "Lemon",     top: "#FFFBE0", bottom: "#B0A870", grid: "#000000" },
		{ name: "Ice",       top: "#EAF8FC", bottom: "#7FA8B4", grid: "#000000" },
		{ name: "Sage",      top: "#EEF2E6", bottom: "#8A9878", grid: "#000000" },
		{ name: "Stone",     top: "#ECE8E2", bottom: "#8E8A84", grid: "#000000" },
		{ name: "Steel",     top: "#E4EAF0", bottom: "#6E7C8A", grid: "#000000" },
		{ name: "Dawn",      top: "#FFE8D6", bottom: "#8899BB", grid: "#000000" },
		{ name: "Ocean",     top: "#D8F0FF", bottom: "#4F7FA0", grid: "#000000" },
		{ name: "Forest",    top: "#E2F0DC", bottom: "#5E7E5A", grid: "#000000" },
		{ name: "Clay",      top: "#F4E2D8", bottom: "#9A6E5C", grid: "#000000" },
		{ name: "Plum",      top: "#F2E2F0", bottom: "#8A6688", grid: "#000000" },
		{ name: "Fog",       top: "#F4F6F8", bottom: "#B8C0C8", grid: "#000000" },
	],
	dark: [
		{ name: "Slate",     top: "#2B3440", bottom: "#0B0F14", grid: "#8899AA" },
		{ name: "Charcoal",  top: "#3C3C3C", bottom: "#121212", grid: "#999999" },
		{ name: "Black",     top: "#000000", bottom: "#000000", grid: "#666666" },
		{ name: "Navy",      top: "#1E2C4C", bottom: "#070B16", grid: "#8094C0" },
		{ name: "Midnight",  top: "#191970", bottom: "#05051A", grid: "#8888CC" },
		{ name: "Forest",    top: "#1E3A2A", bottom: "#08120C", grid: "#7FA08A" },
		{ name: "Wine",      top: "#4A1E2A", bottom: "#12060A", grid: "#B08090" },
		{ name: "Plum",      top: "#3A2448", bottom: "#0E0814", grid: "#A088B0" },
		{ name: "Teal",      top: "#1A3C40", bottom: "#061214", grid: "#7AA8AC" },
		{ name: "Espresso",  top: "#3E2C22", bottom: "#100A06", grid: "#A89080" },
		{ name: "Graphite",  top: "#4A4E54", bottom: "#1A1C1E", grid: "#A0A4A8" },
		{ name: "Ink",       top: "#222831", bottom: "#000000", grid: "#7A8494" },
		{ name: "Ocean",     top: "#12324A", bottom: "#020A12", grid: "#6F9CC0" },
		{ name: "Moss",      top: "#2E3A1E", bottom: "#0C1006", grid: "#98A878" },
		{ name: "Rust",      top: "#4A2A1A", bottom: "#140A04", grid: "#B88A70" },
		{ name: "Indigo",    top: "#2A2A5A", bottom: "#0A0A1A", grid: "#9090C8" },
		{ name: "Steel",     top: "#34404C", bottom: "#101418", grid: "#8C9AA8" },
		{ name: "Aubergine", top: "#3A1E3A", bottom: "#100810", grid: "#A880A8" },
		{ name: "Dusk",      top: "#3A3050", bottom: "#101820", grid: "#9C94B8" },
		{ name: "Smoke",     top: "#2A2A2A", bottom: "#000000", grid: "#808080" },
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
