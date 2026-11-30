///////////////////////////////////////////////////////////////////////////////
//
//	Copyright (c) 2026, Perry L Miller IV
//	All rights reserved.
//	MIT License: https://opensource.org/licenses/mit-license.html
//
///////////////////////////////////////////////////////////////////////////////

///////////////////////////////////////////////////////////////////////////////
//
//	Component for showing which GPU draws, and what it can do.
//
///////////////////////////////////////////////////////////////////////////////

import { Button } from "./Button";
import { Panel } from "./Panel";
import { useTheme } from "@mui/material";
import {
	useCallback,
	useMemo,
	useState,
} from "react";
import { Device } from "../../../lib/src";


///////////////////////////////////////////////////////////////////////////////
//
//	What WebGL says the GPU is. Some browsers hide this from WebGPU but not
//	from WebGL. It's asked for once, because it makes a WebGL context.
//
///////////////////////////////////////////////////////////////////////////////

interface IWebGLInfo
{
	vendor: string;
	renderer: string;
}
let webGLInfo: ( IWebGLInfo | null | undefined ) = undefined;

const getWebGLInfo = () : ( IWebGLInfo | null ) =>
{
	if ( undefined !== webGLInfo )
	{
		return webGLInfo;
	}

	webGLInfo = null;
	const canvas = document.createElement ( "canvas" );
	const gl = ( canvas.getContext ( "webgl2" ) ?? canvas.getContext ( "webgl" ) );
	if ( !gl )
	{
		return webGLInfo;
	}

	// Without the extension, the names are often only the browser's.
	const ext = gl.getExtension ( "WEBGL_debug_renderer_info" );
	const vendor: unknown = gl.getParameter ( ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR );
	const renderer: unknown = gl.getParameter ( ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER );
	webGLInfo = { vendor: String ( vendor ), renderer: String ( renderer ) };

	// Let the browser free the context now.
	gl.getExtension ( "WEBGL_lose_context" )?.loseContext();
	return webGLInfo;
};


///////////////////////////////////////////////////////////////////////////////
//
//	Make the text about the GPU.
//
///////////////////////////////////////////////////////////////////////////////

const makeText = () : string =>
{
	const lines: string[] = [];
	const add = ( name: string, value: ( string | number ) ) =>
	{
		lines.push ( `  ${name}: ${value}` );
	};
	const mb = ( bytes: number ) => `${Math.round ( bytes / ( 1024 * 1024 ) )} MB`;

	// The WebGPU adapter.
	lines.push ( "WebGPU" );
	if ( Device.valid )
	{
		const { adapterInfo: info, adapterLimits: limits, device, preferredFormat } = Device.instance;
		const { vendor, architecture, description } = info;
		if ( vendor || architecture || info.device || description )
		{
			add ( "Vendor", ( vendor || "-" ) );
			add ( "Architecture", ( architecture || "-" ) );
			add ( "Device", ( info.device || "-" ) );
			add ( "Description", ( description || "-" ) );
		}
		else
		{
			lines.push ( "  The browser hides which GPU" );
		}

		// Not every browser says yet.
		const fallback = ( info as Partial < GPUAdapterInfo > ).isFallbackAdapter;
		add ( "Software", ( ( undefined === fallback ) ? "unknown" : ( fallback ? "yes" : "no" ) ) );
		add ( "GPU timestamps", ( device.features.has ( "timestamp-query" ) ? "yes" : "no (approximate times)" ) );
		add ( "Canvas format", preferredFormat );
		add ( "Max texture size", limits.maxTextureDimension2D );
		add ( "Max buffer size", mb ( limits.maxBufferSize ) );
		add ( "Max storage binding", mb ( limits.maxStorageBufferBindingSize ) );
		add ( "Max bind groups", limits.maxBindGroups );
	}
	else
	{
		lines.push ( "  No device" );
	}

	// What WebGL says, which may be another GPU.
	lines.push ( "WebGL (may be another GPU)" );
	const gl = getWebGLInfo();
	if ( gl )
	{
		add ( "Vendor", gl.vendor );
		add ( "Renderer", gl.renderer );
	}
	else
	{
		lines.push ( "  No WebGL" );
	}

	return lines.join ( "\n" );
};


///////////////////////////////////////////////////////////////////////////////
//
//	GPU info component.
//
///////////////////////////////////////////////////////////////////////////////

export function GpuInfo ()
{
	// Get the application state.
	const { palette } = useTheme();
	const [ copied, setCopied ] = useState ( false );

	//
	// The text, made when the panel is shown.
	//
	const text = useMemo ( makeText, [] );

	//
	// Get the background color for the panel.
	//
	const panelBackground = useMemo ( () =>
	{
		// Add alpha to the color.
		return ( palette.background.paper + "5" );
	},
	[ palette ] );

	//
	// Copy the text, with the browser, to the clipboard.
	//
	const handleCopy = useCallback ( () =>
	{
		const report = `${text}\nBrowser\n  ${navigator.userAgent}\n`;
		navigator.clipboard.writeText ( report ).then ( () =>
		{
			setCopied ( true );
			setTimeout ( () => { setCopied ( false ); }, 2000 );
		} ).catch ( ( error: unknown ) =>
		{
			console.error ( "Failed to copy the GPU info:", error );
		} );
	},
	[ text ] );

	// Render the panel.
	return (
		<Panel
			style = { {
				background: panelBackground,
			} }
		>
			<div
				style = { {
					display: "flex",
					flexDirection: "column",
					alignItems: "flex-start",
					paddingLeft: "4px",
					minWidth: "104px",
				} }
			>
				<div
					style = { {
						whiteSpace: "pre",
						fontSize: "12px",
					} }
				>
					{ text }
				</div>
				<div
					style = { {
						marginTop: "6px",
					} }
				>
					<Button
						outlined = { true }
						onClick = { handleCopy }
					>
						{ copied ? "Copied" : "Copy" }
					</Button>
				</div>
			</div>
		</Panel>
	);
}
