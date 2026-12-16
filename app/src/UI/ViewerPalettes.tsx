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
//	says "Default", and the one in use has a check mark. Below them are the
//	user's own colors, and the color pickers that change them. It stays open
//	until the click is somewhere else, so that others can be tried.
//
///////////////////////////////////////////////////////////////////////////////

import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CheckIcon from "@mui/icons-material/Check";
import {
	ButtonBase,
	Popover,
	useTheme,
} from "@mui/material";
import {
	MouseEvent,
	ReactNode,
	useCallback,
	useState,
} from "react";
import {
	CUSTOM_PALETTE_NAME,
	useViewerPalette,
	useViewerPaletteStore,
} from "../State";
import { type IViewerPalette, VIEWER_PALETTES } from "./Theme";


///////////////////////////////////////////////////////////////////////////////
//
//	Constants used below.
//
///////////////////////////////////////////////////////////////////////////////

// The size of each rectangle, which is 4:3.
const WIDTH = 48;
const HEIGHT = 36;

// How the rectangles are laid out. The row of the user's own colors has the
// same columns, so that it lines up.
const GRID_STYLE = {
	display: "grid",
	gridTemplateColumns: `repeat(4, ${WIDTH}px)`,
	gap: "6px",
	padding: "8px",
};

// The colors that have a color picker.
const COLOR_PICKERS: { key: ( "top" | "bottom" | "grid" ), label: string }[] = [
	{ key: "top",    label: "Top" },
	{ key: "bottom", label: "Bottom" },
	{ key: "grid",   label: "Grid" },
];


///////////////////////////////////////////////////////////////////////////////
//
//	A rectangle filled with the palette's background. Its content is drawn in
//	the grid color, which shows up on the background like the grid's lines do.
//
///////////////////////////////////////////////////////////////////////////////

interface ISwatchProps
{
	item: IViewerPalette;
	isCurrent: boolean;
	onClick: () => void;
	children?: ReactNode;
}

function Swatch ( { item, isCurrent, onClick, children }: ISwatchProps )
{
	const { palette } = useTheme();

	return (
		<ButtonBase
			title = { item.name }
			aria-label = { `${item.name} background` }
			aria-pressed = { isCurrent }
			onClick = { onClick }
			sx = { {
				width: `${WIDTH}px`,
				height: `${HEIGHT}px`,
				borderRadius: "4px",
				border: `1px solid ${palette.divider}`,
				backgroundImage: `linear-gradient(${item.top}, ${item.bottom})`,
				color: item.grid,
				fontSize: "10px",
				":hover": { borderColor: palette.secondary.main },
				"&.Mui-focusVisible": { outline: `2px solid ${palette.primary.main}` },
			} }
		>
			{ isCurrent ? <CheckIcon style = { { fontSize: "20px" } } /> : children }
		</ButtonBase>
	);
}


///////////////////////////////////////////////////////////////////////////////
//
//	The component.
//
///////////////////////////////////////////////////////////////////////////////

export function ViewerPalettes ()
{
	// Get the state.
	const { palette, typography } = useTheme();
	const { mode } = palette;
	const current = useViewerPalette();
	const savedCustom = useViewerPaletteStore ( ( store ) => store.customs[mode] );
	const setCustom = useViewerPaletteStore ( ( store ) => store.setCustom );
	const setName = useViewerPaletteStore ( ( store ) => store.setName );
	const [ anchor, setAnchor ] = useState < HTMLElement | null > ( null );

	// The user's own colors. Until there are some, they're the current ones.
	const custom = ( savedCustom ?? { ...current, name: CUSTOM_PALETTE_NAME } );

	//
	// Handle the drop-down opening and closing.
	//
	const handleOpen = useCallback ( ( event: MouseEvent < HTMLElement > ) =>
	{
		setAnchor ( event.currentTarget );
	},
	[] );
	const handleClose = useCallback ( () =>
	{
		setAnchor ( null );
	},
	[] );

	// Render the components.
	return (
		<>
			<ButtonBase
				aria-haspopup = "dialog"
				aria-expanded = { null !== anchor }
				onClick = { handleOpen }
				sx = { {
					// Like the "Load samples" drop-down.
					...typography.body1,
					marginLeft: "38px",
					padding: "4px 0px 5px 0px",
					fontSize: "14px",
					lineHeight: "1.4375em",
					color: palette.text.primary,
					"&.Mui-focusVisible": { outline: `2px solid ${palette.primary.main}` },
				} }
			>
				Background
				<ArrowDropDownIcon
					style = { {
						// So the icon doesn't make the button taller.
						margin: "-4px 0px",
						color: palette.action.active,
						transform: ( anchor ? "rotate(180deg)" : "none" ),
					} }
				/>
			</ButtonBase>
			<Popover
				open = { null !== anchor }
				anchorEl = { anchor }
				onClose = { handleClose }
				anchorOrigin = { { vertical: "bottom", horizontal: "left" } }
			>
				<div style = { GRID_STYLE }>
					{ VIEWER_PALETTES[mode].map ( ( item ) =>
						<Swatch
							key = { item.name }
							item = { item }
							isCurrent = { item.name === current.name }
							onClick = { () => { setName ( mode, item.name ); } }
						>
							{ ( item.name === palette.viewer.name ) ? "Default" : null }
						</Swatch>
					) }
				</div>
				<div
					style = { {
						...GRID_STYLE,
						borderTop: `1px solid ${palette.divider}`,
						fontSize: "11px",
						textAlign: "center",
					} }
				>
					<div>
						<Swatch
							item = { custom }
							isCurrent = { CUSTOM_PALETTE_NAME === current.name }
							onClick = { () => { setCustom ( mode, custom ); } }
						/>
						<div>{ CUSTOM_PALETTE_NAME }</div>
					</div>
					{ COLOR_PICKERS.map ( ( { key, label } ) =>
						// These show the current colors, so changing one of them
						// starts from the palette in use.
						<label key = { key }>
							<input
								type = "color"
								value = { current[key].toLowerCase() }
								onChange = { ( event ) => { setCustom ( mode, { ...current, [ key ]: event.target.value } ); } }
								style = { {
									display: "block",
									width: `${WIDTH}px`,
									height: `${HEIGHT}px`,
									padding: "2px",
									cursor: "pointer",
								} }
							/>
							{ label }
						</label>
					) }
				</div>
			</Popover>
		</>
	);
}
