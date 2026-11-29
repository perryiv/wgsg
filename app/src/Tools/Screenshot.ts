///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Copy a screenshot of a viewer to the clipboard, or save it to a file.
//
///////////////////////////////////////////////////////////////////////////////

import type { Surface } from "../../../lib/src";


///////////////////////////////////////////////////////////////////////////////
//
//	The parts of the File System Access API used below. Firefox and Safari
//	don't have it, and TypeScript's DOM types don't either.
//
///////////////////////////////////////////////////////////////////////////////

interface IWritableFile
{
	write: ( data: Blob ) => Promise < void >;
	close: () => Promise < void >;
}
interface IFileHandle
{
	createWritable: () => Promise < IWritableFile >;
}
interface ISaveFilePickerOptions
{
	id?: string;
	suggestedName?: string;
	types?: { description: string, accept: Record < string, string[] > }[];
}
type ISaveFilePicker = ( options: ISaveFilePickerOptions ) => Promise < IFileHandle >;


///////////////////////////////////////////////////////////////////////////////
//
//	Constants.
//
///////////////////////////////////////////////////////////////////////////////

const FILE_NAME = "screenshot.png";


///////////////////////////////////////////////////////////////////////////////
/**
 * Copy a screenshot to the clipboard. Call it when the user clicks, because
 * browsers only let a page write to the clipboard then. The image is given
 * to the clipboard as a promise, so the click still counts while it's made.
 * @param {Surface} viewer - The viewer.
 * @returns {Promise<void>} Resolves when it's copied.
 */
///////////////////////////////////////////////////////////////////////////////

export const copyScreenshot = async ( viewer: Surface ) : Promise < void > =>
{
	const item = new ClipboardItem ( { "image/png": viewer.getImage() } );
	await navigator.clipboard.write ( [ item ] );
};


///////////////////////////////////////////////////////////////////////////////
/**
 * Save a screenshot to a file. Where the browser can, the user picks the
 * folder and name, and the next time it starts in the same folder. Where it
 * can't, the image is downloaded, which goes where the browser puts
 * downloads, or asks, as its settings say. Call it when the user clicks,
 * because browsers only show the picker then.
 * @param {Surface} viewer - The viewer.
 * @returns {Promise<boolean>} True if it was saved, false if the user
 * cancelled.
 */
///////////////////////////////////////////////////////////////////////////////

export const saveScreenshot = async ( viewer: Surface ) : Promise < boolean > =>
{
	// Can we ask where to save it?
	const picker = ( globalThis as { showSaveFilePicker?: ISaveFilePicker } ).showSaveFilePicker;
	if ( picker )
	{
		// Ask first, while the click still counts.
		let handle: IFileHandle;
		try
		{
			handle = await picker ( {
				id: "wgsg-screenshot",
				suggestedName: FILE_NAME,
				types: [ { description: "PNG image", accept: { "image/png": [ ".png" ] } } ],
			} );
		}
		catch ( error )
		{
			if ( ( error instanceof DOMException ) && ( "AbortError" === error.name ) )
			{
				return false;
			}
			throw error;
		}

		const image = await viewer.getImage();
		const file = await handle.createWritable();
		await file.write ( image );
		await file.close();
		return true;
	}

	// Otherwise, download it.
	const image = await viewer.getImage();
	const url = URL.createObjectURL ( image );
	try
	{
		const link = document.createElement ( "a" );
		link.href = url;
		link.download = FILE_NAME;
		link.click();
	}
	finally
	{
		// The download has its own copy once it starts.
		setTimeout ( () => { URL.revokeObjectURL ( url ); }, 1000 );
	}
	return true;
};
