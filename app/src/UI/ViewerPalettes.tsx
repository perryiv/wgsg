///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	The "Background" drop-down, which shows the viewer palettes for the
//	theme's mode in a grid, to pick one. Each is a small rectangle shaped a
//	little like the viewer, filled with its background. The theme's own
//	says "Default", and the one in use has a check mark. It stays open
//	after a pick, until the click is somewhere else.
//
///////////////////////////////////////////////////////////////////////////////

import CheckIcon from "@mui/icons-material/Check";
import {
	MenuItem,
	Select,
	SelectChangeEvent,
	useTheme,
} from "@mui/material";
import {
	useCallback,
	useRef,
	useState,
} from "react";
import { useViewerPalette, useViewerPaletteStore } from "../State";
import { VIEWER_PALETTES } from "./Theme";


///////////////////////////////////////////////////////////////////////////////
//
//	Constants used below.
//
///////////////////////////////////////////////////////////////////////////////

// The size of each rectangle, which is 4:3.
const WIDTH = 48;
const HEIGHT = 36;

// How many rectangles in each row.
const COLUMNS = 4;


///////////////////////////////////////////////////////////////////////////////
//
//	The component.
//
///////////////////////////////////////////////////////////////////////////////

export function ViewerPalettes ()
{
	// Get the state.
	const { palette } = useTheme();
	const current = useViewerPalette();
	const setName = useViewerPaletteStore ( ( store ) => store.setName );
	const [ open, setOpen ] = useState ( false );
	const picked = useRef ( false );

	// The palettes for the theme's mode. The theme's own is the default.
	const { mode } = palette;
	const palettes = VIEWER_PALETTES[mode];
	const defaultName = palette.viewer.name;

	//
	// Handle a palette being picked.
	//
	const handleChange = useCallback ( ( event: SelectChangeEvent ) =>
	{
		setName ( mode, event.target.value );
	},
	[ mode, setName ] );

	//
	// Handle the drop-down opening.
	//
	const handleOpen = useCallback ( () =>
	{
		setOpen ( true );
	},
	[] );

	//
	// Handle a click on a palette. It comes before the drop-down's request to
	// close, so this says to ignore that request.
	//
	const handlePick = useCallback ( () =>
	{
		picked.current = true;
	},
	[] );

	//
	// Handle the drop-down's request to close. It stays open when a palette
	// is picked, so that others can be tried, and closes when the click is
	// somewhere else, or for the escape or tab keys.
	//
	const handleClose = useCallback ( () =>
	{
		if ( picked.current )
		{
			picked.current = false;
			return;
		}
		setOpen ( false );
	},
	[] );

	// Render the components.
	return (
		<Select
			variant = "standard"
			disableUnderline = { true }
			value = { current.name }
			open = { open }
			onOpen = { handleOpen }
			onClose = { handleClose }
			onChange = { handleChange }
			renderValue = { () => "Background" }
			sx = { {
				// Like the "Load samples" drop-down.
				marginLeft: "38px",
				fontSize: "14px",
				color: palette.text.primary,
			} }
			MenuProps = { {
				MenuListProps: {
					sx: {
						display: "grid",
						gridTemplateColumns: `repeat(${COLUMNS}, ${WIDTH}px)`,
						gap: "6px",
						padding: "8px",
					},
				},
			} }
		>
			{ palettes.map ( ( item ) =>
				<MenuItem
					key = { item.name }
					value = { item.name }
					onClick = { handlePick }
					title = { item.name }
					aria-label = { `${item.name} background` }
					sx = { {
						width: `${WIDTH}px`,
						height: `${HEIGHT}px`,
						minHeight: 0,
						padding: 0,
						borderRadius: "4px",
						border: `1px solid ${palette.divider}`,
						backgroundImage: `linear-gradient(${item.top}, ${item.bottom})`,
						display: "flex",
						justifyContent: "center",
						alignItems: "center",
						// The grid color shows up on the background, like the
						// grid's lines do.
						color: item.grid,
						fontSize: "10px",
						":hover": { borderColor: palette.secondary.main },
					} }
				>
					{ ( item.name === current.name ) ?
						<CheckIcon style = { { fontSize: "20px" } } /> :
						( ( item.name === defaultName ) ? "Default" : null ) }
				</MenuItem>
			) }
		</Select>
	);
}
