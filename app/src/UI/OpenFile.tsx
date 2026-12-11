///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	A button that opens a model file with the browser's file picker. It works
//	on phones, where files can't be dragged and dropped.
//
///////////////////////////////////////////////////////////////////////////////

import { Button } from "./Button";
import { useMediaQuery } from "@mui/material";
import { useViewerStore } from "../State";
import {
	ChangeEvent,
	CSSProperties,
	useCallback,
	useRef,
} from "react";


///////////////////////////////////////////////////////////////////////////////
//
//	The file types the readers handle.
//
///////////////////////////////////////////////////////////////////////////////

const FILE_TYPES = ".stl,.ply,.gltf,.glb";


///////////////////////////////////////////////////////////////////////////////
//
//	Types for the props.
//
///////////////////////////////////////////////////////////////////////////////

export interface IOpenFileButtonProps
{
	style?: CSSProperties;
	disabled?: boolean;
	outlined?: boolean;
	viewerId?: string; // The current viewer when not given.
}


///////////////////////////////////////////////////////////////////////////////
//
//	Open file button component.
//
///////////////////////////////////////////////////////////////////////////////

export function OpenFileButton ( props: IOpenFileButtonProps )
{
	// Get input.
	const { style, disabled = false, outlined = false, viewerId } = props;

	// Get the state.
	const input = useRef < HTMLInputElement | null > ( null );
	const requestOpenFile = useViewerStore ( ( store ) => store.requestOpenFile );

	// Phones don't know these file types, and may not let them be picked if
	// we only accept them, so only limit the choice when there's a mouse.
	const finePointer = useMediaQuery ( "(pointer: fine)" );

	//
	// Handle the click by showing the file picker.
	//
	const handleClick = useCallback ( () =>
	{
		input.current?.click();
	},
	[] );

	//
	// Handle a file being picked.
	//
	const handleChange = useCallback ( ( event: ChangeEvent < HTMLInputElement > ) =>
	{
		// Get the file before clearing the input, which clears its files.
		const file = event.target.files?.[0];

		// Clear it so that picking the same file again still changes it.
		event.target.value = "";

		if ( file )
		{
			requestOpenFile ( file, viewerId );
		}
	},
	[ requestOpenFile, viewerId ] );

	//
	// Render the components.
	//
	return (
		<>
			<Button
				style = { style }
				disabled = { disabled }
				outlined = { outlined }
				onClick = { handleClick }
			>
				Open file
			</Button>
			<input
				ref = { input }
				type = "file"
				accept = { finePointer ? FILE_TYPES : undefined }
				style = { { display: "none" } }
				onChange = { handleChange }
			/>
		</>
	);
}
